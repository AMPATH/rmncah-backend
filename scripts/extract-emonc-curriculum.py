from pathlib import Path
import pymupdf
from pptx import Presentation

ROOT = Path(__file__).resolve().parents[1]

PDF_DIR = ROOT / "src/database/seeds/data/emonc-modules/slides"
PPT_FILE = Path.home() / "Downloads" / "777 EMONC+LCG Training slides July2026.pptm"

OUTPUT_DIR = ROOT / "src/database/seeds/data/emonc-modules"
PDF_OUTPUT = OUTPUT_DIR / "pdf-extracted-text.txt"
PPT_OUTPUT = OUTPUT_DIR / "powerpoint-extracted-text.txt"


def extract_pdfs():
    files = sorted(PDF_DIR.glob("*.pdf"))

    if not files:
        raise FileNotFoundError(f"No PDFs found in {PDF_DIR}")

    with PDF_OUTPUT.open("w", encoding="utf-8") as output:
        for pdf_file in files:
            output.write("\n" + "=" * 100 + "\n")
            output.write(f"FILE: {pdf_file.name}\n")
            output.write("=" * 100 + "\n")

            try:
                document = pymupdf.open(pdf_file)

                for page_number, page in enumerate(document, start=1):
                    output.write(f"\n--- PAGE {page_number} ---\n")
                    output.write(page.get_text("text"))
                    output.write("\n")

                document.close()

            except Exception as error:
                output.write(f"EXTRACTION ERROR: {error}\n")

    print(f"Extracted text from {len(files)} PDFs")
    print(f"Saved to: {PDF_OUTPUT}")


def extract_powerpoint():
    if not PPT_FILE.exists():
        raise FileNotFoundError(f"PowerPoint not found: {PPT_FILE}")

    presentation = Presentation(str(PPT_FILE))

    with PPT_OUTPUT.open("w", encoding="utf-8") as output:
        for slide_number, slide in enumerate(presentation.slides, start=1):
            output.write("\n" + "=" * 100 + "\n")
            output.write(f"SLIDE {slide_number}\n")
            output.write("=" * 100 + "\n")

            for shape in slide.shapes:
                if shape.has_text_frame:
                    text = shape.text.strip()
                    if text:
                        output.write(text + "\n")

                if shape.has_table:
                    for row in shape.table.rows:
                        output.write(
                            " | ".join(cell.text.strip() for cell in row.cells)
                            + "\n"
                        )

    print(f"Extracted text from {len(presentation.slides)} slides")
    print(f"Saved to: {PPT_OUTPUT}")


if __name__ == "__main__":
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    extract_pdfs()
    extract_powerpoint()
