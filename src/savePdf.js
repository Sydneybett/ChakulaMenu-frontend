import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

export async function savePdf(doc, filename) {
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
    await Share.share({
      title: filename,
      text: "ChakulaMenu PDF Report",
      url: saved.uri,
      dialogTitle: "Open or Save PDF",
    });
  } catch (err) {
    alert("Could not open PDF: " + (err?.message || err));
  }
}
