# T181 獨立複測

從這個目錄執行。需求為 Python 3.11+、Playwright Python（支援 connect_over_cdp 的 no_defaults）、NumPy、Chromium、Three.js 0.128.0。THREE 指向含 build 與 examples 的套件目錄，CHROME 預設為 /usr/bin/chromium。攔截遊戲資源，只從工作樹和 THREE 讀取，不連正式站或登入。診斷頁會略過標題和非必要場景，外部要求被阻擋可能有 ERR_FAILED。請用隔離的本機測試環境。

輸出到 [docs/t181](../../docs/t181/README.md)，會覆寫同名結果。前測保留在 -before 檔案。重做前測可將本目錄複製到 722633b 的獨立工作樹執行，將量測輸出加上 -before 後綴。corner 的前測使用 b19a80b（已把夜鉤猞列為陸獸），可在目前版只移除 roamTarget 的正前方分支重現。診斷腳本不匯入既有測試的量測器。

```sh
python fit.py m
python fit.py f
python fit.py f 10
python between.py
python hair.py m high ultra extreme
python hair.py f high ultra extreme
python shot.py -before
python shot.py
python replay.py
python gallery.py
python probe.py mob
python probe.py edge
python probe.py terrain
python probe.py corner
python sound.py sound-after
python sound.py events
python stats.py
```

fit 的第 2 個參數 10 是女角髮型選單索引，對應 201。shot 和 between 的原始資料取自 git 的 722633b。WebGL 截圖等候換裝完成，固定光線、灰底、關霧和影圖，方便看清披片。mob 與 terrain 以手動時鐘推原始 AI，一次只放一群或單隻進 MOBS。固定亂數起點，分支不同會消耗不同次數，跨情境數字不當成逐隻相同路徑比較。音訊用真實時間，避免與其他重負載測試一起跑。

## 離線重建披肩資料

這段只供重建資料。使用 Zig 0.13 編譯暫存檔，原始 C 和線上 Wasm 保持原樣。bake 讀取前測排名找出候選幀，使用不同初始位移重試，寫入胸椎座標系的半毫米整數修正。輸出需另行複驗才可放進 map/m 並重蓋版本章。

```sh
export OUT="$(mktemp -d)"
export BAKE="$OUT/fit.wasm"
patch -o "$OUT/fit.c" ../../game/cloak_fit.c < bake/fit.patch
zig cc -O3 -ffast-math -g0 -target wasm32-freestanding -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all "$OUT/fit.c" -o "$BAKE"
python bake.py
```

## 追加驗收

```sh
PRE_PAUSE=1 python probe.py mob
PRE_PAUSE=1 python probe.py terrain
python idle.py
```

PRE_PAUSE 取 9e00895 的入口頁，對照修復卡點後、縮短休息前的狀態。-trial 是加入錯峰後、尚未合計跨目標停步的中間結果。最後再以目前版本執行 mob、terrain、edge 和 stats。分布保留截尾段，原始數據同時記錄群組總觀察幀、全員 idle、兩隻以上 idle、全員零位移、主動休息重疊（最後一欄僅最終版有）。重跑時場景排程和遠處資源完成時間可能造成不同路徑。
