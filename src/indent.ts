import { Extension } from "@tiptap/core";
export const ParagraphIndent = Extension.create({
  name: "paragraphIndent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) =>
              Math.max(
                0,
                Math.min(
                  8,
                  parseInt(el.getAttribute("data-indent") || "0", 10) || 0,
                ),
              ),
            renderHTML: (attrs) =>
              attrs.indent
                ? {
                    "data-indent": attrs.indent,
                    style: "margin-inline-start: " + attrs.indent * 1.5 + "em",
                  }
                : {},
          },
        },
      },
    ];
  },
});
