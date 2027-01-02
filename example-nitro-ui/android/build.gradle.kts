plugins {
  id("com.android.application") version "8.13.2" apply false
  id("com.android.library") version "8.13.2" apply false
  id("org.jetbrains.kotlin.android") version "2.2.0" apply false
}

// The runtime compiles the adapter, so its unit tests belong to the same module.
project(":runtime") {
  plugins.withId("com.android.library") {
    extensions.configure<com.android.build.api.dsl.LibraryExtension> {
      sourceSets.getByName("test").java.srcDir(rootProject.file("runtime-tests"))
    }
  }
}
