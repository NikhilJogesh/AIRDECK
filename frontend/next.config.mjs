export default {
  devIndicators: false,
  ...(process.env.NEXT_PUBLIC_DEMO === "true"
    ? {
        output: "export",
        trailingSlash: true,
        basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
      }
    : {}),
};
