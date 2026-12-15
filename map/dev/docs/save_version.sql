-- ============================================================================
-- 登界 REALMCLIMB：雲端存檔安全與版本修正（12-15，save-now 分支；尚未套用到伺服器）
--
-- 【給製作人：怎麼執行】
--   0. 先備份（萬一要復原）：Supabase 後台 → SQL Editor → New query，執行下面兩條，把結果整段複製存到記事本：
--        select pg_get_functiondef('public.player_set(jsonb)'::regprocedure);
--        select pg_get_functiondef('public.player_update(jsonb)'::regprocedure);
--        select policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'players';
--      再執行下面這條確認 players 有開 RLS（rowsecurity 要是 true；false 請先停下來問）：
--        select relname, relrowsecurity as rowsecurity from pg_class where oid = 'public.players'::regclass;
--   1. New query → 把這整份檔案貼上 → 按右下「Run」。看到「Success. No rows returned」就完成。
--      可以重複執行（每段都是「有就更新、沒有就建立」），不會刪掉或改動任何玩家已存的資料。
--   2. 確認（新開一個 query，貼上執行）：
--        select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'players' order by 1;
--          → 只會有 players_insert_self (INSERT)、players_read_self (SELECT)、players_update_self (UPDATE) 三條。
--            若還有其他 SELECT 或 ALL 的政策（例如 players_read 或自己加過的），代表還有人能讀全表，請先停下來問。
--        select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('player_save_v', 'player_set', 'player_update') order by 1;
--          → 應該看到 player_save_v、player_set、player_update 三列。
--        select count(*) from pg_views where schemaname = 'public' and viewname = 'players_public';
--          → 0（舊草稿曾建過的公開 view，這份會先移除）。
--   3. 前端：已部署含 player_save_v 呼叫的新地圖（save-now 分支合併後）才會用到 A 段；在那之前執行也沒關係（舊前端不呼叫它）。
--      新地圖每次開頁第一次存檔會自動用 player_save_v；伺服器沒有這支函式時才改用舊做法。
--   要復原：見檔案最後的「復原」段（只還原 player_set、player_update、移除 player_save_v；讀取權限維持只讀自己）。
--      不要重跑舊的 sql/schema.sql 來復原：舊版會重新開放所有登入者讀全表（本分支已同步更新 sql/schema.sql）。
--
-- 【這份修了什麼】
--   A. player_save_v：資料庫原子拒絕「過期寫入」（另一台裝置／分頁有較新進度時，不讓舊的蓋掉）；
--      沒有存檔列時先建空列再合併（不整列覆蓋，舊版角色不會被清掉）；位置 map1pos 也帶角色與移動時間，過期封包不會讓位置倒退。
--   B. player_set 保留新地圖欄位：舊版（萬獸原野）註冊角色、匯入角色是「整列覆蓋」，原本會把新地圖的 map1／map1pos 一起蓋掉。
--      改成：寫入的資料沒有帶這兩欄時，保留資料庫裡原本的。（舊版前端不用改。）
--   C. 讀取權限：原本 players_read 讓所有登入者（含匿名）都能讀「全部玩家」的整列存檔（含 map1 的本機快照與位置）。
--      改成只能讀自己的。目前前端（新地圖、舊版 js/sb/db.js）都只透過 player_get 讀自己的列，不受影響。
--      之後若要公開顯示（排行榜等），再另外設計只含必要欄位、受權限控管的讀取方式。
-- ============================================================================


-- ---------------------------------------------------------------------------
-- A. player_save_v：帶版本號的淺合併（新地圖 map/mp/save.js 用）
--   存檔格式（data 的頂層欄位）：
--     map1    ：{ v:2, sv:<版本號>, t:<saved_at 毫秒>, dev:<裝置代號>, cid:<角色>, ls:{rc_ 鍵…}, pos:{…} }
--     map1pos ：{ X, Y, y, f, t, sv, dev, cid }（只有位置）
--   規則：
--     沒有存檔列 → 先建一列空的（on conflict do nothing），再鎖住該列（select … for update）在同一交易合併。
--     進度（p_patch 有 p_key）：目前版本 cur_sv 比寫入者「最後看到的版本」p_base 新、而且是別的裝置寫的 → 拒絕（ok:false）；
--       p_sv 不大於 cur_sv（同一裝置較舊的請求晚到）→ 進度不寫（不倒退），回 ok:true、stale:true。
--     位置（p_key||'pos'）：要屬於寫入後的目前角色（cid），同一角色只收移動時間 t 較新的。
--     其他欄位 → 跟 player_update 一樣淺合併。
--   security invoker：跟 player_update 一樣受 RLS 約束，只能改自己的列。
-- ---------------------------------------------------------------------------
create or replace function public.player_save_v(p_patch jsonb, p_key text, p_sv bigint, p_base bigint, p_dev text)
returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v uuid := auth.uid();
  pkey text;
  row_data jsonb;
  cur jsonb; cur_sv bigint; cur_dev text;
  new_pos jsonb; cur_pos jsonb; eff_cid text; eff_sv bigint; eff_dev text; np_sv bigint; np_t bigint; cp_sv bigint; cp_t bigint;
  take_prog boolean := false; take_pos boolean := false;
  patch jsonb;
begin
  if v is null then raise exception 'not_signed_in'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'bad_data'; end if;
  if p_key is null or p_key !~ '^[a-z0-9_]{1,28}$' then raise exception 'bad_key'; end if;
  pkey := p_key || 'pos';   -- 位置欄位（map1 → map1pos）
  if p_patch ? p_key and (p_sv is null or p_sv < 1) then raise exception 'bad_data'; end if;

  -- 沒有存檔列就先建一列空的（已經有就不動：絕不整列覆蓋舊版角色），同一個交易裡鎖住再合併
  insert into public.players (user_id, data) values (v, '{}'::jsonb) on conflict (user_id) do nothing;
  select data into row_data from public.players where user_id = v for update;

  -- 進度：雲端版本比寫入者最後看到的新、而且是別的裝置寫的 → 拒絕；同裝置較舊的請求晚到 → 不寫（不倒退）
  if p_patch ? p_key then
    cur := row_data -> p_key;
    if cur is not null and jsonb_typeof(cur) = 'object' and (cur ->> 'sv') ~ '^[0-9]{1,15}$' then
      cur_sv := (cur ->> 'sv')::bigint; cur_dev := cur ->> 'dev';
      if cur_sv > coalesce(p_base, 0) and cur_dev is distinct from p_dev then
        return jsonb_build_object('ok', false, 'sv', cur_sv, 'dev', cur_dev, 't', cur -> 't');
      end if;
      take_prog := cur_sv < p_sv;
    else
      take_prog := true;
    end if;
  end if;

  -- 位置（Astra T52）：
  --   1. 要屬於（寫入後的）目前角色（cid）。
  --   2. 寫入者的基準過期（雲端進度在 p_base 之後被別的裝置推進過）→ 不收，不論位置時間多新。
  --   3. 位置的版本 sv 不能低於（寫入後的）有效進度版本。
  --   4. 同一角色：先比版本 sv，版本相同才比移動時間 t；較舊版本不能只靠較大的裝置時間勝出。
  new_pos := p_patch -> pkey;
  if new_pos is not null and jsonb_typeof(new_pos) = 'object' then
    eff_cid := case when take_prog then p_patch -> p_key ->> 'cid' else row_data -> p_key ->> 'cid' end;
    eff_sv := case when take_prog then p_sv
                   when (row_data -> p_key ->> 'sv') ~ '^[0-9]{1,15}$' then (row_data -> p_key ->> 'sv')::bigint else 0 end;
    eff_dev := case when take_prog then p_dev else row_data -> p_key ->> 'dev' end;
    np_sv := case when (new_pos ->> 'sv') ~ '^[0-9]{1,15}$' then (new_pos ->> 'sv')::bigint else 0 end;
    np_t := case when (new_pos ->> 't') ~ '^[0-9]{1,15}$' then (new_pos ->> 't')::bigint else 0 end;
    cur_pos := row_data -> pkey;
    cp_sv := case when (cur_pos ->> 'sv') ~ '^[0-9]{1,15}$' then (cur_pos ->> 'sv')::bigint else 0 end;
    cp_t := case when (cur_pos ->> 't') ~ '^[0-9]{1,15}$' then (cur_pos ->> 't')::bigint else 0 end;
    take_pos := (eff_cid is null or eff_cid = '' or (new_pos ->> 'cid') is not distinct from eff_cid)
      and not (not take_prog and eff_sv > coalesce(p_base, 0) and eff_dev is distinct from p_dev)
      and np_sv >= eff_sv
      and (cur_pos is null or jsonb_typeof(cur_pos) <> 'object'
           or (cur_pos ->> 'cid') is distinct from (new_pos ->> 'cid')
           or np_sv > cp_sv or (np_sv = cp_sv and np_t > cp_t));
  end if;

  patch := (p_patch - p_key) - pkey;
  if take_prog then patch := patch || jsonb_build_object(p_key, p_patch -> p_key); end if;
  if take_pos then patch := patch || jsonb_build_object(pkey, new_pos); end if;
  if patch <> '{}'::jsonb then update public.players set data = data || patch where user_id = v; end if;

  if p_patch ? p_key and not take_prog then
    return jsonb_build_object('ok', true, 'stale', true, 'sv', cur_sv, 'pos', take_pos);
  end if;
  return jsonb_build_object('ok', true, 'sv', p_sv, 'pos', take_pos);
end $$;

revoke all on function public.player_save_v(jsonb, text, bigint, bigint, text) from public, anon;
grant execute on function public.player_save_v(jsonb, text, bigint, bigint, text) to authenticated;


-- ---------------------------------------------------------------------------
-- B0. map_pos_take：舊的 player_set／player_update 帶進來的位置 map1pos 能不能寫（Astra T52 旁路）
--   雲端已有版本號的進度時：位置必須有版本號與角色、屬於寫入後的角色、版本不低於寫入後的進度版本，
--   同一角色先比版本、同版本再比移動時間；不符合就不寫（保留原本的位置；原本沒有就不留下傳入的）。
--   雲端還沒有版本號的進度（只有舊版地圖用過）：照舊寫入。
-- ---------------------------------------------------------------------------
create or replace function public.map_pos_take(cur_row jsonb, eff_map1 jsonb, new_pos jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  np_sv bigint; np_t bigint; cp jsonb; cp_sv bigint; cp_t bigint; ef_sv bigint;
begin
  if new_pos is null or jsonb_typeof(new_pos) <> 'object' then return false; end if;
  if not coalesce((cur_row -> 'map1' ->> 'sv') ~ '^[0-9]{1,15}$', false) then return true; end if;
  if not coalesce((new_pos ->> 'sv') ~ '^[0-9]{1,15}$', false) or coalesce(new_pos ->> 'cid', '') = '' then return false; end if;
  if (new_pos ->> 'cid') is distinct from (eff_map1 ->> 'cid') then return false; end if;
  np_sv := (new_pos ->> 'sv')::bigint;
  np_t := case when (new_pos ->> 't') ~ '^[0-9]{1,15}$' then (new_pos ->> 't')::bigint else 0 end;
  ef_sv := case when (eff_map1 ->> 'sv') ~ '^[0-9]{1,15}$' then (eff_map1 ->> 'sv')::bigint else 0 end;
  if np_sv < ef_sv then return false; end if;
  cp := cur_row -> 'map1pos';
  if cp is null or jsonb_typeof(cp) <> 'object' or (cp ->> 'cid') is distinct from (new_pos ->> 'cid') then return true; end if;
  cp_sv := case when (cp ->> 'sv') ~ '^[0-9]{1,15}$' then (cp ->> 'sv')::bigint else 0 end;
  cp_t := case when (cp ->> 't') ~ '^[0-9]{1,15}$' then (cp ->> 't')::bigint else 0 end;
  return np_sv > cp_sv or (np_sv = cp_sv and np_t > cp_t);
end $$;
revoke all on function public.map_pos_take(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.map_pos_take(jsonb, jsonb, jsonb) to authenticated;


-- ---------------------------------------------------------------------------
-- B. player_set：
--   - 舊版整列覆蓋（註冊、匯入角色）時，新資料沒帶 map1／map1pos 就沿用原本的。
--   - 只帶 map1／map1pos 的寫入（地圖建列）改成欄位合併，不清掉舊版角色（部署交界時舊版地圖仍可能這樣呼叫）。
--   - 已有版本號的 map1 不被沒有版本號或版本較低的快照蓋掉。
--  C2. player_update：同樣不讓沒有版本號或版本較低的 map1 蓋掉已有版本號的（部署交界的舊版地圖每 30 秒存一次）。
--  B、C2 帶進來的位置 map1pos 都要通過 B0 的 map_pos_take（不倒退、無版本或無角色不收）。
-- ---------------------------------------------------------------------------
create or replace function public.player_set(p_data jsonb) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v uuid := auth.uid();
  cur jsonb;
  nd jsonb;
  map_only boolean;
  stale boolean := false;
begin
  if v is null then raise exception 'not_signed_in'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad_data'; end if;
  insert into public.players (user_id, data) values (v, p_data) on conflict (user_id) do nothing;
  if found then return; end if;   -- 原本沒有列：照原本的建立
  select data into cur from public.players where user_id = v for update;
  -- 只帶新地圖欄位（map1／map1pos）：是地圖在建列（部署交界的舊版地圖、或沒有 player_save_v 時的退路），
  -- 這時列可能剛被舊版建好角色 → 只合併地圖欄位，不清掉 name、lv 等舊版資料
  select coalesce(bool_and(k in ('map1', 'map1pos')), true) into map_only from jsonb_object_keys(p_data) as k;
  if map_only then
    nd := cur || p_data;
  else
    -- 舊版註冊、匯入角色的整列覆蓋：沒帶地圖欄位就沿用原本的
    nd := p_data
      || case when not (p_data ? 'map1') and cur ? 'map1' then jsonb_build_object('map1', cur -> 'map1') else '{}'::jsonb end
      || case when not (p_data ? 'map1pos') and cur ? 'map1pos' then jsonb_build_object('map1pos', cur -> 'map1pos') else '{}'::jsonb end;
  end if;
  -- 已有版本號的地圖存檔，不被沒有版本號（舊版地圖）或版本較低的快照蓋掉
  if (cur -> 'map1' ->> 'sv') ~ '^[0-9]{1,15}$' and p_data ? 'map1'
     and not (coalesce(p_data -> 'map1' ->> 'sv', '') ~ '^[0-9]{1,15}$' and (p_data -> 'map1' ->> 'sv')::bigint >= (cur -> 'map1' ->> 'sv')::bigint) then
    nd := jsonb_set(nd, '{map1}', cur -> 'map1');
    stale := true;   -- 這份快照過期：連同一起送來的位置也不收
  end if;
  -- 傳進來的位置要通過 map_pos_take，否則保留原本的位置（原本沒有就拿掉傳入的）
  if p_data ? 'map1pos' and (stale or not public.map_pos_take(cur, nd -> 'map1', p_data -> 'map1pos')) then
    nd := case when cur ? 'map1pos' then jsonb_set(nd, '{map1pos}', cur -> 'map1pos') else nd - 'map1pos' end;
  end if;
  update public.players set data = nd where user_id = v;
end $$;

revoke all on function public.player_set(jsonb) from public, anon;
grant execute on function public.player_set(jsonb) to authenticated;


-- ---------------------------------------------------------------------------
-- C2. player_update：跟 sql/schema.sql 原本一樣淺合併，只多一條：
--   雲端 map1 已有版本號時，沒有版本號（舊版地圖 v1）或版本較低的 map1 不寫入（連同那次的 map1pos），其他欄位照常合併。
-- ---------------------------------------------------------------------------
create or replace function public.player_update(p_patch jsonb) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v uuid := auth.uid();
  row_data jsonb;
  patch jsonb := p_patch;
begin
  if v is null then raise exception 'not_signed_in'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'bad_data'; end if;
  if p_patch ? 'map1' or p_patch ? 'map1pos' then
    select data into row_data from public.players where user_id = v for update;
    -- 雲端已有版本號的 map1：沒有版本號或版本較低的 map1 不寫
    if p_patch ? 'map1' and (row_data -> 'map1' ->> 'sv') ~ '^[0-9]{1,15}$'
       and not (coalesce(p_patch -> 'map1' ->> 'sv', '') ~ '^[0-9]{1,15}$' and (p_patch -> 'map1' ->> 'sv')::bigint >= (row_data -> 'map1' ->> 'sv')::bigint) then
      patch := (patch - 'map1') - 'map1pos';   -- 過期快照：連同一起送來的位置也不收
    end if;
    -- 位置要通過 map_pos_take（也適用只送位置的更新）
    if patch ? 'map1pos' and not public.map_pos_take(row_data, coalesce(patch -> 'map1', row_data -> 'map1'), patch -> 'map1pos') then
      patch := patch - 'map1pos';
    end if;
  end if;
  update public.players set data = data || patch where user_id = v;
  if not found then raise exception 'not_found'; end if;
end $$;

revoke all on function public.player_update(jsonb) from public, anon;
grant execute on function public.player_update(jsonb) to authenticated;


-- ---------------------------------------------------------------------------
-- C. 讀取權限：自己的存檔只有自己能讀
-- ---------------------------------------------------------------------------
drop view if exists public.players_public;   -- 舊草稿曾建過的公開 view（會繞過 RLS），一律移除
drop policy if exists players_read on public.players;
drop policy if exists players_read_self on public.players;
create policy players_read_self on public.players
  for select to authenticated using (user_id = auth.uid());

-- 讓 API 立刻認得新函式與權限
notify pgrst, 'reload schema';


-- ============================================================================
-- 【復原】（平常不要執行；只有 A、B 段出問題時，把下面「--」開頭的幾行去掉註解符號後單獨執行）
--   只還原 player_set、player_update 成原本的寫法、移除 player_save_v。讀取權限維持只讀自己（不要恢復 players_read）。
--   前端不用改：沒有 player_save_v 時新地圖會自動改用舊做法。
-- ============================================================================
-- drop function if exists public.player_save_v(jsonb, text, bigint, bigint, text);
-- -- （map_pos_take 只被 B、C2 使用，還原後留著也不影響；要清掉的話在最後加 drop function if exists public.map_pos_take(jsonb, jsonb, jsonb);）
-- create or replace function public.player_set(p_data jsonb) returns void
-- language plpgsql security invoker set search_path = public, pg_temp as $$
-- declare v uuid := auth.uid();
-- begin
--   if v is null then raise exception 'not_signed_in'; end if;
--   if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad_data'; end if;
--   insert into public.players (user_id, data) values (v, p_data)
--   on conflict (user_id) do update set data = excluded.data;
-- end $$;
-- create or replace function public.player_update(p_patch jsonb) returns void
-- language plpgsql security invoker set search_path = public, pg_temp as $$
-- declare v uuid := auth.uid();
-- begin
--   if v is null then raise exception 'not_signed_in'; end if;
--   if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'bad_data'; end if;
--   update public.players set data = data || p_patch where user_id = v;
--   if not found then raise exception 'not_found'; end if;
-- end $$;
-- notify pgrst, 'reload schema';
