-- ============================================================================
-- 登界 REALMCLIMB：雲端存檔安全與版本修正（12-15，save-now 分支；尚未套用到伺服器）
--
-- 【給製作人：怎麼執行】
--   1. 打開 Supabase 後台 → 左邊選單「SQL Editor」→ 右上「New query」。
--   2. 把這整份檔案貼上 → 按右下「Run」。看到「Success. No rows returned」就完成。
--      可以重複執行（每段都是「有就更新、沒有就建立」），不會刪掉或改動任何玩家已存的資料。
--   3. 確認（在同一個 SQL Editor 新開一個 query，貼上執行）：
--        select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'players' order by 1;
--          → 應該看到 players_insert_self (INSERT)、players_read_self (SELECT)、players_update_self (UPDATE)，
--            而且「沒有」players_read。
--        select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('player_save_v', 'player_set') order by 1;
--          → 應該看到 player_save_v、player_set 兩列。
--        select * from public.players_public limit 5;
--          → 只會看到 serial、name、updated_at 三欄（沒有存檔內容、沒有位置）。
--   4. 不用改前端、不用重新部署：新地圖每次開頁第一次存檔會自動偵測到 player_save_v 並改用它。
--   出問題要還原：只要再執行 sql/schema.sql（原本那份），就會回到原本的 player_set 與讀取權限；player_save_v 留著不影響。
--
-- 【這份修了什麼】
--   A. player_save_v：資料庫原子拒絕「過期寫入」（另一台裝置／分頁有較新進度時，不讓舊的蓋掉）。
--   B. player_set 保留新地圖欄位：舊版（萬獸原野）註冊角色、匯入角色是「整列覆蓋」，原本會把新地圖的 map1／map1pos 一起蓋掉。
--      改成：寫入的資料沒有帶這兩欄時，保留資料庫裡原本的。（舊版前端不用改。）
--   C. 讀取權限：原本 players_read 讓所有登入者（含匿名）都能讀「全部玩家」的整列存檔（含 map1 的本機快照與位置）。
--      改成只能讀自己的；需要公開顯示的資訊（角色名、UID 流水號）另開 players_public（只有這幾欄）。
--      目前前端都只透過 player_get 讀自己的列，不受影響。
-- ============================================================================


-- ---------------------------------------------------------------------------
-- A. player_save_v：帶版本號的淺合併（新地圖 map/mp/save.js 用）
--   存檔格式（data 的頂層欄位）：
--     map1    ：{ v:2, sv:<版本號>, t:<saved_at 毫秒>, dev:<裝置代號>, cid:<角色>, ls:{rc_ 鍵…}, pos:{…} }
--     map1pos ：{ X, Y, y, f, t, sv, dev, cid }（只有位置）
--   規則：
--     p_key 欄位目前版本 cur_sv 比寫入者「最後看到的版本」p_base 新、而且是別的裝置寫的 → 拒絕（回傳 ok:false 與雲端版本）。
--     p_sv 不大於 cur_sv（同一裝置較舊的請求晚到）→ 進度不寫（不倒退），其他欄位（位置）照寫，回傳 ok:true。
--     其他 → data = data || p_patch（跟 player_update 一樣的淺合併）。
--   security invoker：跟 player_update 一樣受 RLS 約束，只能改自己的列。
-- ---------------------------------------------------------------------------
create or replace function public.player_save_v(p_patch jsonb, p_key text, p_sv bigint, p_base bigint, p_dev text)
returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v uuid := auth.uid();
  cur jsonb;
  cur_sv bigint;
  cur_dev text;
begin
  if v is null then raise exception 'not_signed_in'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'bad_data'; end if;
  if p_key is null or p_key !~ '^[a-z0-9_]{1,32}$' then raise exception 'bad_key'; end if;
  if p_sv is null or p_sv < 1 then raise exception 'bad_data'; end if;

  select data -> p_key into cur from public.players where user_id = v for update;
  if not found then raise exception 'not_found'; end if;   -- 前端收到 not_found 會改用 player_set 建立存檔列

  if cur is not null and jsonb_typeof(cur) = 'object' and (cur ->> 'sv') ~ '^[0-9]{1,15}$' then
    cur_sv := (cur ->> 'sv')::bigint;
    cur_dev := cur ->> 'dev';
    if cur_sv > coalesce(p_base, 0) and cur_dev is distinct from p_dev then
      return jsonb_build_object('ok', false, 'sv', cur_sv, 'dev', cur_dev, 't', cur -> 't');
    end if;
    if cur_sv >= p_sv then
      update public.players set data = data || (p_patch - p_key) where user_id = v;
      return jsonb_build_object('ok', true, 'stale', true, 'sv', cur_sv);
    end if;
  end if;

  update public.players set data = data || p_patch where user_id = v;
  return jsonb_build_object('ok', true, 'sv', p_sv);
end $$;

revoke all on function public.player_save_v(jsonb, text, bigint, bigint, text) from public, anon;
grant execute on function public.player_save_v(jsonb, text, bigint, bigint, text) to authenticated;


-- ---------------------------------------------------------------------------
-- B. player_set：整列覆蓋時保留新地圖欄位（map1、map1pos）
--   跟 sql/schema.sql 原本的 player_set 一樣，只多了「新資料沒帶 map1／map1pos 就沿用舊的」。
-- ---------------------------------------------------------------------------
create or replace function public.player_set(p_data jsonb) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'not_signed_in'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad_data'; end if;
  insert into public.players as p (user_id, data) values (v, p_data)
  on conflict (user_id) do update set data = excluded.data
    || case when not (excluded.data ? 'map1') and p.data ? 'map1' then jsonb_build_object('map1', p.data -> 'map1') else '{}'::jsonb end
    || case when not (excluded.data ? 'map1pos') and p.data ? 'map1pos' then jsonb_build_object('map1pos', p.data -> 'map1pos') else '{}'::jsonb end;
end $$;

revoke all on function public.player_set(jsonb) from public, anon;
grant execute on function public.player_set(jsonb) to authenticated;


-- ---------------------------------------------------------------------------
-- C. 讀取權限：自己的存檔只有自己能讀；公開資訊另開 players_public
-- ---------------------------------------------------------------------------
drop policy if exists players_read on public.players;
drop policy if exists players_read_self on public.players;
create policy players_read_self on public.players
  for select to authenticated using (user_id = auth.uid());

-- 公開顯示用（排行榜、名牌等之後要用到時）：只有角色名與 UID 流水號，沒有存檔內容與位置。
-- 這個 view 以建立者權限讀表（不受上面 RLS 限制），所以「只能」放可以公開的欄位。
create or replace view public.players_public as
  select (data ->> 'uid')::text as serial, left(data ->> 'name', 24) as name, updated_at
  from public.players
  where data ? 'name';
revoke all on public.players_public from public, anon;
grant select on public.players_public to authenticated;

-- 讓 API 立刻認得新函式與權限
notify pgrst, 'reload schema';
