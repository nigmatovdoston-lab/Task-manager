# Вся логика живёт в WebView-ассетах, обфусцировать в java-части нечего.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
