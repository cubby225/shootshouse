plugins { id("com.android.application") }

val copyWeb = tasks.register<Copy>("copyWeb") {
  from(rootDir.resolve("../web")); into(layout.buildDirectory.dir("webAssets/web"))
}

android {
  namespace = "com.shootshouse.app"
  compileSdk = 37
  defaultConfig {
    applicationId = "com.shootshouse.app"
    minSdk = 31
    targetSdk = 36
    versionCode = 1
    versionName = "0.1"
    // 0 works with Developer Mode on. For a store release, use the values from Meta's Wearables Developer Center.
    manifestPlaceholders["mwdat_application_id"] = "0"
    manifestPlaceholders["mwdat_client_token"] = "0"
  }
  compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
  packaging { resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" } }
  // The phone app and the browser version share one set of screens and one scorer.
  sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("webAssets").get().asFile)
}
tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
  implementation("androidx.activity:activity-ktx:1.13.0")
  implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.11.1")
  val dat = "1.2.0"
  implementation("com.meta.wearable:mwdat-core:$dat")
  implementation("com.meta.wearable:mwdat-camera:$dat")
  implementation("com.meta.wearable:mwdat-speech:$dat")
}
