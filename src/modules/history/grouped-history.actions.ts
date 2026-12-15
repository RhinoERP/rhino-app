"use server";

import {
  type GroupDocumentsRequest,
  getHistoryGroupDocuments,
} from "./grouped-history.service";

export async function loadHistoryGroupDocumentsAction(
  request: GroupDocumentsRequest
) {
  return await getHistoryGroupDocuments(request);
}
