export interface MainPreviewVariables {
  APPROVED_PR_NUMBER: "main";
  APPROVED_SOURCE_SHA: string;
  APPROVED_VERIFY_RUN: string;
}
export function resolveMainPreview(
  response: unknown,
  workflowId: number,
  mainSha: string,
  repository: string | undefined,
): MainPreviewVariables;
