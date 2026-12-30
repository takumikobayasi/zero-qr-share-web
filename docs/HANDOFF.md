# ZERO QR共有 Web
index.htmlをHTTPSで公開して使う。相手のAndroidの標準カメラはこのページを開く入口。連続QRの読み取りと復元はページ内のカメラを使う。
256KB上限、150バイト単位のフレームを繰り返す。欠損フレームは次の周回で補完。受信完了時にSHA-256照合。ファイルはブラウザ内で処理。カメラの許可が必要。
公開先の予定は https://takumikobayasi.github.io/zero-qr-share-web/ 。まだ公開していない。QRの内容を見られる距離で第三者も読み取れる。
