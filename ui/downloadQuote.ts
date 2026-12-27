import pdfMake from "pdfmake/build/pdfmake";
import type { ContentTable, CustomTableLayout, TableCell } from "pdfmake/interfaces";
import { quoteDocument, quoteWidths, type QuoteCell, type Sheet } from "./quoteDocument";
import regularFont from "@expo-google-fonts/noto-sans-kr/400Regular/NotoSansKR_400Regular.ttf?url";
import boldFont from "@expo-google-fonts/noto-sans-kr/700Bold/NotoSansKR_700Bold.ttf?url";

const layout: CustomTableLayout = {
  hLineWidth: () => 0.5, vLineWidth: () => 0.5,
  paddingTop: () => 4, paddingBottom: () => 4,
  paddingLeft: () => 3, paddingRight: () => 3,
};
function table(rows: QuoteCell[][], widths: number[], headerRows = 0): ContentTable {
  return {layout, table: {
    widths: widths.map(w => w+"%"), headerRows, dontBreakRows: true,
    body: rows.map(row => row.flatMap(c => {
      const cell: TableCell = {
        text: c.emphasis ? [{text: c.emphasis, color:"#b00000"}, c.text] :
          c.watermark ? [c.text, {text:" "+c.watermark, color:"#888888", fontSize:7}] : c.text,
        bold: c.heading, fillColor: c.heading ? "#ebebeb" : undefined, colSpan: c.span,
        alignment: c.amount ? "right" : c.span === 7 ? "left" : "center",
      };
      return [cell, ...Array.from({length:(c.span ?? 1)-1}, () => ({}))];
    })),
  }};
}

// Supply fonts from the packaged app, so the downloaded file also works offline.
async function fontData(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error("견적서 글꼴을 불러올 수 없습니다.");
  const blob = await r.blob();
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("견적서 글꼴을 읽을 수 없습니다."));
    reader.readAsDataURL(blob);
  });
}

export async function downloadQuote(sheet: Sheet, number: string) {
  if (!sheet.saved && !sheet.confirmed) throw new Error("견적 금액을 먼저 확정하세요.");
  const doc = quoteDocument(sheet);
  const [regular, bold] = await Promise.all([fontData(regularFont), fontData(boldFont)]);
  const file = pdfMake.createPdf({
    info:{title: number+" 견적서"}, pageSize:"A4", pageMargins:[31,36,31,36],
    defaultStyle:{font:"Noto", fontSize:9},
    content:[
      {text:"견 적 서", bold:true, fontSize:20, alignment:"center", margin:[0,0,0,18]},
      {text:"공 급 자", bold:true, alignment:"right", margin:[0,0,0,4]},
      {columns:[
        {...table(doc.recipient, quoteWidths.recipient), width:"38%"},
        {...table(doc.issuer, quoteWidths.issuer), width:"*", fontSize:8},
      ], columnGap:12},
      {text:"※ 아래와 같이 견적합니다.", bold:true, margin:[0,12,0,4]},
      table([doc.headings, ...doc.items, ...doc.footer], quoteWidths.items, 1),
    ],
  }, {}, {Noto:{normal:"regular.ttf", bold:"bold.ttf", italics:"regular.ttf", bolditalics:"bold.ttf"}},
  {"regular.ttf":regular, "bold.ttf":bold});
  // Build inside the awaited call so layout errors reach the list's error message.
  const stream = file.getStream();
  const blob = await new Promise<Blob>((resolve,reject) => {
    const chunks: ArrayBuffer[] = [];
    stream.on("data", (chunk: Uint8Array) => chunks.push(new Uint8Array(chunk).buffer));
    stream.on("end", () => resolve(new Blob(chunks,{type:"application/pdf"})));
    stream.on("error",reject);
    stream.end();
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = "견적서_"+number+".pdf"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
