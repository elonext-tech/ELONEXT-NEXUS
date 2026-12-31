# Só no emulador: o APK de testes usa estas bibliotecas de dentro do aplicativo. O que se entrega não traz isto.
-keep class androidx.concurrent.futures.** { *; }
-keep class androidx.tracing.** { *; }
-keep class com.google.common.util.concurrent.ListenableFuture { *; }
-keep class kotlin.** { *; }
-keep class kotlinx.coroutines.** { *; }
-dontwarn kotlin.**
-dontwarn kotlinx.coroutines.**
