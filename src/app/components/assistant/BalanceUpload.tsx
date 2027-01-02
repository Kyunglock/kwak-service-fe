import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/app/components/ui/overlay/dialog";

export function BalanceUpload({ disabled, portfolio, onSubmit }: {
  disabled: boolean;
  portfolio?: string;
  onSubmit: (image: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<File>();
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  const valid = image && ["image/jpeg", "image/png", "image/webp"].includes(image.type)
    && image.size > 0 && image.size <= 4 * 1024 * 1024;

  return <>
    <input hidden type="file" ref={picker} accept="image/jpeg,image/png,image/webp"
      onChange={e => { setImage(e.target.files?.[0]); e.target.value = ""; }} />
    <button type="button" disabled={disabled} title="잔고 캡처 첨부" aria-label="잔고 캡처 첨부"
      onClick={() => picker.current?.click()}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted disabled:opacity-40">
      <ImagePlus className="h-5 w-5" />
    </button>
    <Dialog open={!!image} onOpenChange={open => { if (!open) setImage(undefined); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>잔고 캡처 확인</DialogTitle>
          <DialogDescription>
            {portfolio}의 보유 내역과 비교합니다. 계좌번호와 이름은 가리고 종목명, 보유 수량, 평단가와 통화가 보이는지 확인해 주세요.
          </DialogDescription>
        </DialogHeader>
        {valid ? <img src={preview || undefined} className="max-h-[45dvh] w-full object-contain rounded-lg" alt="선택한 잔고 캡처" />
          : <p role="alert">4MB 이하의 PNG, JPG, WebP 파일을 선택해 주세요.</p>}
        <p className="text-sm text-muted-foreground">분석을 누르면 이미지가 AI로 전송됩니다. 거래는 검토 후 저장할 수 있어요.</p>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => picker.current?.click()}>다시 선택</button>
          <button type="button" disabled={disabled || !valid} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-40"
            onClick={() => { if (valid) { onSubmit(image); setImage(undefined); } }}>잔고 분석</button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
