// A write that was done and left the person something to do (Larena, 2026-12-25;
// simai.dataview-port 1.19.0, simai.property-view-port 1.25.0): the host's answer
// is `applied` with `message` and `message_status: "warning"`. The sentence goes
// to the page's one notification area as a warning, which the Framework keeps
// until a person closes it (SF.notify, owner decision C114). Without the field,
// or with another word in it, nothing is shown, as before.
//
// Taken from the View set (view-common/answer-warning.js of ui-view e6b229600);
// sf-view and sf-view-properties both use it.

// Reads the components ask by themselves, again and again: they say nothing.
const READS = new Set(["query.change", "query.count", "tree.expand", "node.targets",
    "record.load", "group.load", "field.options", "record.history", "record.neighbours"]);

export function warnOfAnswer(intent, answer, source) {
    if (answer?.answer !== "applied" || answer.message_status !== "warning" || READS.has(intent)) return null;
    const title = typeof answer.message === "string" ? answer.message.trim() : "";
    if (!title) return null;
    // No key: the same sentence again counts up, another one stands beside it.
    return globalThis.SF?.notify?.({status: "warning", title, duration: 0, source}) ?? null;
}
