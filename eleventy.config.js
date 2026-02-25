import { HtmlBasePlugin } from "@11ty/eleventy";

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(HtmlBasePlugin);
  eleventyConfig.addFilter("json", function (value, space = 2) {
    return JSON.stringify(value, null, space);
  });
  eleventyConfig.addFilter("recordPathId", function (value) {
    return encodeURIComponent(String(value)).replace(/%/g, "_");
  });

  return {
    dir: {
      input: "src",
      includes: "_includes",
      layouts: "_layouts",
      data: "_data",
      output: "_site"
    },
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk"
  };
}
