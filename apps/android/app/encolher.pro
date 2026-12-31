# Tira das bibliotecas de terceiros o que ninguém chama. O código do ELONEXT fica inteiro e nada muda de nome:
# o motor de voz é chamado por JNI pelo nome, e a auditoria guarda nomes de classes.
# Sem otimizar: só sai o que ninguém chama, e o emulador prova o mesmo código que se entrega.
-dontobfuscate
-dontoptimize
-keep class tech.elonext.** { *; }
-keep class com.elonext.** { *; }
-keep class com.k2fsa.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
