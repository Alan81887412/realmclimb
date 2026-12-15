-- 登界 REALMCLIMB：雲端存檔「由資料庫拒絕過期寫入」（12-15，尚未套用到伺服器；需要製作人／管理者在 Supabase SQL Editor 執行）
--
-- 為什麼需要：目前 player_update 是淺合併、沒有版本檢查。前端（map/mp/save.js）在寫入前先讀一次雲端比對版本，
--   但「讀 → 寫」之間另一台裝置仍可能插進來；離開頁面的 keepalive 也來不及先讀。這支函式在資料庫裡鎖住該列、比對、寫入一次完成。
-- 前端不用改：map/mp/mp.js 每次開頁第一次存檔會先試 player_save_v，伺服器沒有這支函式（404／PGRST202）就自動改用舊做法；
--   套用這份 SQL 後，下次開頁自動改走這支。
--
-- 存檔格式（data 的頂層欄位）：
--   map1    ：{ v:2, sv:<版本號>, t:<saved_at 毫秒>, dev:<裝置代號>, cid:<角色>, ls:{rc_ 鍵…}, pos:{…} }
--   map1pos ：{ X, Y, y, f, t, sv, dev, cid }（只有位置）
-- 規則：
--   p_key 欄位目前的版本號 cur_sv 比「寫入者最後看到的版本」p_base 新，而且是別的裝置寫的（dev 不同）→ 拒絕（回傳 ok:false 與雲端版本）。
--   p_sv 不大於 cur_sv（同一裝置較舊的請求晚到）→ 不寫進度，但回傳 ok:true（前端視為已確認，它手上已經有更新的版本會再送）。
--   其他 → data = data || p_patch（與 player_update 相同的淺合併）。
-- 安全：security invoker（跟 player_update 一樣受 RLS 約束，只能改自己的列），固定 search_path，全部參數化。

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

  if cur is not null and jsonb_typeof(cur) = 'object' and (cur ->> 'sv') ~ '^[0-9]+$' then
    cur_sv := (cur ->> 'sv')::bigint;
    cur_dev := cur ->> 'dev';
    if cur_sv > coalesce(p_base, 0) and cur_dev is distinct from p_dev then
      return jsonb_build_object('ok', false, 'sv', cur_sv, 'dev', cur_dev, 't', cur -> 't');
    end if;
    if cur_sv >= p_sv then
      -- 同一裝置較舊的請求晚到：進度不倒退，只更新其他欄位（例如位置）
      update public.players set data = data || (p_patch - p_key) where user_id = v;
      return jsonb_build_object('ok', true, 'stale', true, 'sv', cur_sv);
    end if;
  end if;

  update public.players set data = data || p_patch where user_id = v;
  return jsonb_build_object('ok', true, 'sv', p_sv);
end $$;

revoke all on function public.player_save_v(jsonb, text, bigint, bigint, text) from public, anon;
grant execute on function public.player_save_v(jsonb, text, bigint, bigint, text) to authenticated;

-- 驗證（用已登入的玩家身分在 SQL Editor 模擬不方便，建議直接開兩台裝置試）：
--   1. 裝置 A 升級 → 雲端 map1.sv 增加、dev 是 A。
--   2. 裝置 B（開頁後沒重新載入）升級 → 回傳 ok:false，B 右上顯示「已暫停（有較新進度）」並提示重新載入。
