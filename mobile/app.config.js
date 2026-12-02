
module.exports = ({ config }) => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

  const plugins = [...(config.plugins || [])];

  // Google Sign-In native configuration
  if (iosClientId) {
    const clientIdPrefix = iosClientId.replace(
      /\.apps\.googleusercontent\.com$/,
      ""
    );

    const iosUrlScheme =
      `com.googleusercontent.apps.${clientIdPrefix}`;

    const googlePluginName =
      "@react-native-google-signin/google-signin";

    const existingPluginIndex = plugins.findIndex(
      (plugin) =>
        (Array.isArray(plugin) ? plugin[0] : plugin) ===
        googlePluginName
    );

    const googlePlugin = [
      googlePluginName,
      {
        iosUrlScheme,
      },
    ];

    if (existingPluginIndex !== -1) {
      plugins[existingPluginIndex] = googlePlugin;
    } else {
      plugins.push(googlePlugin);
    }
  }

  return {
    ...config,

    name: config.name || "Ownora",
    slug: config.slug || "brightnest",

    ios: {
      ...config.ios,
      bundleIdentifier: "in.brightnest.shop",
    },

    android: {
      ...config.android,
      package: "in.brightnest.shop",
    },

    plugins,
  };
};
