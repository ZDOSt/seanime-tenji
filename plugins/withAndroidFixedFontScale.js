const { withMainApplication } = require("expo/config-plugins")

/**
 * Tenji lays text out with fixed pixel sizes. On Android 14+ the system applies nonlinear font scaling
 * when a device has a non-default font size (common on tablets), but React Native measures text with the
 * linear scale — measured labels end up narrower than their rendered glyphs and get clipped
 * ("Action" -> "Actio", "Airs in 3d" -> "Airs"). Pin the font scale to 1 so the UI is identical and
 * correctly measured on every device size.
 */
function withAndroidFixedFontScale(config) {
    return withMainApplication(config, (cfg) => {
        let src = cfg.modResults.contents
        if (src.includes("attachBaseContext")) return cfg
        src = src.replace(
            "import android.app.Application",
            "import android.app.Application\nimport android.content.Context",
        )
        src = src.replace(
            "class MainApplication : Application(), ReactApplication {",
            "class MainApplication : Application(), ReactApplication {\n\n  override fun attachBaseContext(newBase: Context) {\n    val base = newBase.resources.configuration\n    val fixed = android.content.res.Configuration(base)\n    fixed.fontScale = 1f\n    super.attachBaseContext(newBase.createConfigurationContext(fixed))\n  }",
        )
        cfg.modResults.contents = src
        return cfg
    })
}

module.exports = withAndroidFixedFontScale
