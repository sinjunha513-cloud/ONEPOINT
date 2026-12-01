@file:Suppress("DEPRECATION_ERROR")

rootProject.layout.buildDirectory.set(file("../build"))

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

// Older plugins still declare API 34, while their lifecycle dependency needs 36.
// Keep one compile API across app and libraries; minimum Android stays unchanged.
subprojects {
    layout.buildDirectory.set(rootProject.layout.buildDirectory.dir(name))
    afterEvaluate {
        extensions.findByType<com.android.build.gradle.LibraryExtension>()?.let {
            if ((it.compileSdk ?: 0) < 36) it.compileSdk = 36
        }
    }
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
