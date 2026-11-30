export const NotificationLinks = {
  case: (caseId: string) => `/mpdsr/cases/${caseId}`,
  assignment: (assignmentId: string) =>
    `/mpdsr/recommendations/assignments/${assignmentId}`,
  escalations: () => `/mpdsr/escalations`,
};
