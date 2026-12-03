export function notifyAssignee(ticket: { id: string; title: string }, assigneeId: string) {
  console.info(`[notificacao] chamado #${ticket.id} (${ticket.title}) atribuido para ${assigneeId}`)
}
