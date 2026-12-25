import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset URLs, so the build works under any GitHub Pages path.
  base: "./",
  build: {
    // jsPDF imports these on demand for HTML and SVG rendering, which the timetable doesn't use.
    rolldownOptions: { external: ["canvg", "dompurify", "html2canvas"] },
  },
});
