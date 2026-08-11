# Task Galaxy

Задачи как планеты, подзадачи как их спутники. Клик по планете — карточка задачи,
клик по подзадаче — переключение статуса (не начато → в процессе → готово).
Цвет планеты интерполируется по доле выполненных подзадач.

Реализация макета `Task Galaxy.dc.html` из Claude Design.

## Структура

```
web/           веб-версия; она же — ассеты Android-приложения
  index.html
  styles.css
  app.js       сцена three.js + состояние задач + панели
  vendor/      three.js 0.128 и OrbitControls, локально
  fonts/       Space Grotesk и Inter (latin + cyrillic), локально
android/       обёртка: полноэкранный WebView, офлайн, без интернет-разрешения
```

Ассеты не дублируются: `android/app/build.gradle` подключает `../../web`
как `assets.srcDirs`, так что apk собирается из тех же файлов, что открываются в браузере.

## Веб

Любой статический сервер из папки `web/`, например:

```bash
npx serve web
```

## APK

Нужны JDK 17 и Android SDK (compileSdk 34).

```bash
cd android && ./gradlew assembleDebug
```

Готовый файл: `android/app/build/outputs/apk/debug/app-debug.apk`.

Без локального SDK apk собирается в GitHub Actions — workflow
`.github/workflows/android.yml`, файл скачивается из артефактов сборки.

Релизной подписи в проекте нет: `assembleRelease` даст неподписанный apk,
для установки нужен собственный keystore.
