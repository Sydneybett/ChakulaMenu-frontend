import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { FileOpener } from "@capacitor-community/file-opener";
import { Share } from "@capacitor/share";

function applyCompanyFooter(doc) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.text(
      `Designed by Sydney Digital Solutions DSL | Tel: 0759766212   (Page ${i} of ${pageCount})`,
      pageWidth / 2,
      pageHeight - 8,
      { align: "center" }
    );
  }
}

export async function savePdf(doc, filename) {
  applyCompanyFooter(doc);
  if (!Capacitor.isNativePlatform()) {
    doc.save(filename);
    return;
  }
  try {
    const dataUri = doc.output("datauristring");
    const base64Data = dataUri.split(",")[1];
    const saved = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });
    try {
      await FileOpener.open({
        filePath: saved.uri,
        contentType: "application/pdf",
        openWithDefault: false,
      });
    } catch (_openErr) {
      await Share.share({
        title: filename,
        text: "ChakulaMenu Report - Sydney Digital Solutions (0759766212)",
        url: saved.uri,
        dialogTitle: "Open or Share PDF",
      });
    }
  } catch (err) {
    alert("Could not open PDF: " + (err?.message || err));
  }
}
