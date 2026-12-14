# 灰狼實機骨架驗收

從儲存庫根目錄執行，需 Python Playwright、Chromium、FFmpeg（含 libx264 和 drawtext）、繁體中文字型及 npm。只在本機啟動靜態伺服器，錄影使用 three.js r128，直接讀原始 GLTF、Meshopt 與 Meshy 片段。測試入口獨立於遊戲。

```sh
npm install --prefix /tmp/wolflab three@0.128.0
export THREE=/tmp/wolflab/node_modules/three
python3 map/dev/test/wolf/record.py blind
```

[奔跑盲測](../../out/wolf_blind.mp4) 每段 2.4 秒，先原速播放全部五段再以半速重播。每秒獨立取樣 60 格，雙視角共用同一個姿勢。先看原速下的重心與節奏，再看半速下落腳、抬腿與伸展。代號順序見 film.mjs，盲測前請勿揭露。

這是原始速度假設的對照組。參考以 10.1 m/s 前進，其餘都以 6.6 m/s 前進。依指定倍率播放，僅沿模型前向縮放各腳相對靜止位置的行程，以肩肘或髖膝雙節解回原骨架，不縮骨長。各組取整個週期的最低蒙皮取樣點定地高，刻意不套後續鎖腳，以免校正掩蓋差異。
