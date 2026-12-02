const fs = require("node:fs");
for (const dir of ["cmaps", "standard_fonts"])
  fs.cpSync("node_modules/pdfjs-dist/" + dir, "dist/pdf-assets/" + dir, {
    recursive: true,
  });
