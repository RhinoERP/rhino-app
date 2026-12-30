"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  downloadSaleDetailPdf,
  getSaleDetailPdfDownloadError,
} from "../utils/sale-detail-pdf-download";

export function useSaleDetailPdf(orgSlug: string, saleId: string) {
  const [isDownloading, setIsDownloading] = useState(false);
  const pending = useRef(false);

  const download = async () => {
    if (pending.current) {
      return;
    }
    pending.current = true;
    setIsDownloading(true);
    try {
      await downloadSaleDetailPdf(orgSlug, saleId);
    } catch (error) {
      toast.error(getSaleDetailPdfDownloadError(error));
    } finally {
      pending.current = false;
      setIsDownloading(false);
    }
  };

  return { download, isDownloading };
}
