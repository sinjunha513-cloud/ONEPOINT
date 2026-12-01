// Flutter and several Firebase plugins still use AGP's compatibility DSL.
@file:Suppress("DEPRECATION_ERROR")

import java.util.Properties

plugins {
    id("com.android.application")
    id("com.google.gms.google-services")
    id("kotlin-android")
    id("dev.flutter.flutter-gradle-plugin")
}

val releaseSigning = Properties()
val releaseSigningFile = rootProject.file("key.properties")
if (releaseSigningFile.exists()) releaseSigningFile.inputStream().use { releaseSigning.load(it) }
val needsReleaseSigning = gradle.startParameter.taskNames.any { it.contains("release", ignoreCase = true) }
if (needsReleaseSigning && !releaseSigningFile.exists()) {
    throw GradleException("Release signing is missing. Create android/key.properties using tool/setup-android-signing.ps1.")
}

android {
    namespace = "com.seoandjunny.onepoint"
    compileSdk = flutter.compileSdkVersion

    ndkVersion = "30.0.16248370"

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.seoandjunny.onepoint"
        
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    buildTypes {
        release {
            if (releaseSigningFile.exists()) {
                signingConfig = signingConfigs.create("release") {
                    keyAlias = releaseSigning.getProperty("keyAlias")
                    keyPassword = releaseSigning.getProperty("keyPassword")
                    storeFile = file(releaseSigning.getProperty("storeFile"))
                    storePassword = releaseSigning.getProperty("storePassword")
                }
            }
        }
    }
}

flutter {
    source = "../.."
}

kotlin {
    compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
}
