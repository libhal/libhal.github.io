// Copies each table's headings into its cells, so that extra.css can show every
// row as a card with labels on a phone.
document$.subscribe(() => {
  for (const table of document.querySelectorAll(".md-typeset table")) {
    const headings = table.querySelectorAll("thead th");
    if (headings.length === 0) {
      continue;
    }
    for (const row of table.querySelectorAll("tbody tr")) {
      headings.forEach((heading, column) => {
        row.cells[column]?.setAttribute("data-label", heading.textContent);
      });
    }
    table.setAttribute("data-cards", "");
  }
});
