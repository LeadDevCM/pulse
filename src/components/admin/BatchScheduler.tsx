"use client";

import { useState, useEffect, useCallback } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Card from "@/components/ui/Card";
import Table from "@/components/ui/Table";
import Badge from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  IconPlus,
  IconCalendarEvent,
  IconTrash,
  IconRefresh,
  IconUsers,
  IconCheck,
  IconX,
  IconChevronDown,
  IconChevronUp,
  IconInfoCircle,
} from "@tabler/icons-react";

interface ClientWithMeta {
  id: string;
  name: string;
  clinicianId: string;
  smsApproved?: boolean;
  lastSurveySentAt?: string | null;
}

interface BatchEntryDraft {
  clientId: string;
  clientName: string;
  clinicianId: string;
  appointmentTime: string;
  sendAfterMinutes: number;
  smsApproved?: boolean;
}

interface BatchEntryStatus {
  clientId: string;
  clinicianId: string;
  appointmentTime: string;
  sendAfterMinutes: number;
  status: string;
}

interface BatchStatus {
  id: string;
  date: string;
  templateId?: string;
  templateName?: string;
  createdAt: string;
  total: number;
  sent: number;
  failed: number;
  expired: number;
  cancelled: number;
  pending: number;
  complete: boolean;
  entries?: BatchEntryStatus[];
}

export default function BatchScheduler() {
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [templateId, setTemplateId] = useState("");
  const [entries, setEntries] = useState<BatchEntryDraft[]>([]);
  const [clients, setClients] = useState<ClientWithMeta[]>([]);
  const [clientMap, setClientMap] = useState<Record<string, ClientWithMeta>>({});
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [selectedClient, setSelectedClient] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const [appointmentTime, setAppointmentTime] = useState("");
  const [delay, setDelay] = useState("90");
  const [loading, setLoading] = useState(false);
  const [batchQueue, setBatchQueue] = useState<BatchStatus[]>([]);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [cancellingBatch, setCancellingBatch] = useState<string | null>(null);
  const [cancellingEntry, setCancellingEntry] = useState<string | null>(null);
  const { addToast } = useToast();

  const approvedClients = clients.filter((c) => c.smsApproved);

  const filteredClients = clients.filter((c) =>
    c.name.toLowerCase().includes(clientSearch.toLowerCase())
  );

  const formatDate = (d: string) => new Date(d).toLocaleDateString();

  const loadBatches = useCallback(async () => {
    try {
      const res = await fetch("/api/sms/batch");
      if (res.ok) {
        const data = await res.json();
        setBatchQueue(data.batches || []);
      }
    } catch { /* best-effort */ }
  }, []);

  useEffect(() => {
    fetch("/api/admin/clients").then((r) => r.json()).then((d) => {
      const list: ClientWithMeta[] = d.clients || [];
      setClients(list);
      setClientMap(Object.fromEntries(list.map((c) => [c.id, c])));
    }).catch(() => {});
    fetch("/api/admin/templates").then((r) => r.json()).then((d) => {
      const t = d.templates || [];
      setTemplates(t);
      if (t.length > 0 && !templateId) setTemplateId(t[0].id);
    }).catch(() => {});
    loadBatches();
  }, []);

  useEffect(() => {
    const hasIncomplete = batchQueue.some((b) => !b.complete);
    if (!hasIncomplete) return;
    const interval = setInterval(loadBatches, 5000);
    return () => clearInterval(interval);
  }, [batchQueue, loadBatches]);

  const addEntry = () => {
    const client = clients.find((c) => c.id === selectedClient);
    if (!client || !appointmentTime) return;
    if (entries.some((e) => e.clientId === client.id)) {
      addToast(`${client.name} is already in the batch`, "error");
      return;
    }
    setEntries([...entries, {
      clientId: client.id,
      clientName: client.name,
      clinicianId: client.clinicianId,
      appointmentTime,
      sendAfterMinutes: Number(delay),
      smsApproved: client.smsApproved,
    }]);
    setSelectedClient("");
    setClientSearch("");
  };

  const addAllApproved = () => {
    if (!appointmentTime) {
      addToast("Set an appointment time first", "error");
      return;
    }
    const existing = new Set(entries.map((e) => e.clientId));
    const newEntries = approvedClients
      .filter((c) => !existing.has(c.id))
      .map((c) => ({
        clientId: c.id,
        clientName: c.name,
        clinicianId: c.clinicianId,
        appointmentTime,
        sendAfterMinutes: Number(delay),
        smsApproved: c.smsApproved,
      }));
    if (newEntries.length === 0) {
      addToast("All approved clients are already in the batch", "error");
      return;
    }
    setEntries([...entries, ...newEntries]);
    addToast(`Added ${newEntries.length} client${newEntries.length !== 1 ? "s" : ""}`, "success");
  };

  const removeEntry = (index: number) => {
    setEntries(entries.filter((_, i) => i !== index));
  };

  const submitBatch = async () => {
    if (entries.length === 0 || !templateId) return;
    const unapproved = entries.filter((e) => !e.smsApproved);
    if (unapproved.length > 0) {
      const names = unapproved.map((e) => e.clientName).join(", ");
      if (!confirm(`${unapproved.length} client${unapproved.length !== 1 ? "s are" : " is"} not SMS-approved and will not receive a text: ${names}\n\nRemove them and continue?`)) return;
      setEntries(entries.filter((e) => e.smsApproved));
      return;
    }
    setLoading(true);
    const res = await fetch("/api/sms/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date,
        templateId,
        entries: entries.map((e) => ({
          clientId: e.clientId,
          clinicianId: e.clinicianId,
          appointmentTime: e.appointmentTime,
          sendAfterMinutes: e.sendAfterMinutes,
        })),
      }),
    });
    if (res.ok) {
      const selectedTemplate = templates.find((t) => t.id === templateId);
      addToast(`Batch scheduled: ${entries.length} ${selectedTemplate?.name || ""} surveys`, "success");
      setEntries([]);
      loadBatches();
    } else {
      addToast("Failed to schedule batch", "error");
    }
    setLoading(false);
  };

  const cancelBatch = async (batchId: string) => {
    if (!confirm("Cancel all pending surveys in this batch?")) return;
    setCancellingBatch(batchId);
    try {
      const res = await fetch(`/api/sms/batch/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_all" }),
      });
      if (res.ok) {
        const data = await res.json();
        addToast(`Cancelled ${data.cancelled} pending survey${data.cancelled !== 1 ? "s" : ""}`, "success");
        loadBatches();
      } else {
        addToast("Failed to cancel batch", "error");
      }
    } catch { addToast("Network error", "error"); }
    setCancellingBatch(null);
  };

  const cancelEntry = async (batchId: string, entryIndex: number) => {
    const key = `${batchId}:${entryIndex}`;
    setCancellingEntry(key);
    try {
      const res = await fetch(`/api/sms/batch/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_entry", entryIndex }),
      });
      if (res.ok) {
        addToast("Survey cancelled", "success");
        loadBatches();
      } else {
        const data = await res.json().catch(() => ({}));
        addToast(data.error === "entry_not_cancellable" ? "This entry can no longer be cancelled" : "Failed to cancel", "error");
      }
    } catch { addToast("Network error", "error"); }
    setCancellingEntry(null);
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "sent": return <Badge variant="success">Sent</Badge>;
      case "failed": return <Badge variant="error">Failed</Badge>;
      case "expired": return <Badge variant="error">Expired</Badge>;
      case "cancelled": return <Badge variant="default">Cancelled</Badge>;
      case "consent_pending": return <Badge variant="warning">Awaiting Consent</Badge>;
      default: return <Badge variant="warning">Pending</Badge>;
    }
  };

  const pendingBatches = batchQueue.filter((b) => b.pending > 0);

  return (
    <div className="space-y-6">
      {/* SMS approval info banner */}
      <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-800">
        <IconInfoCircle size={18} className="shrink-0 mt-0.5" />
        <div>
          <strong>Only SMS-approved clients will receive survey texts.</strong> Clients must have the SMS checkbox enabled on their client record. Currently <strong>{approvedClients.length}</strong> of {clients.length} clients are approved.
        </div>
      </div>

      {/* Pending sends summary */}
      {pendingBatches.length > 0 && (
        <Card>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-text">Pending Sends</h3>
              <button onClick={loadBatches} className="p-1 text-text-secondary hover:text-text transition-colors" title="Refresh">
                <IconRefresh size={16} />
              </button>
            </div>
            <div className="space-y-2">
              {pendingBatches.map((b) => {
                const isExpanded = expandedBatchId === b.id;
                return (
                  <div key={b.id} className="border border-border rounded-lg overflow-hidden">
                    <div className="flex items-center gap-3 px-3 py-2 bg-bg-alt/50 text-sm">
                      <button
                        onClick={() => setExpandedBatchId(isExpanded ? null : b.id)}
                        className="p-0.5 text-text-secondary hover:text-text transition-colors"
                      >
                        {isExpanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
                      </button>
                      <span className="font-medium text-text min-w-[90px]">{b.date}</span>
                      {b.templateName && <Badge variant="default">{b.templateName}</Badge>}
                      <div className="flex items-center gap-2 ml-auto">
                        <Badge variant="warning">{b.pending} pending</Badge>
                        {b.sent > 0 && <Badge variant="success">{b.sent} sent</Badge>}
                        {b.cancelled > 0 && <Badge variant="default">{b.cancelled} cancelled</Badge>}
                      </div>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => cancelBatch(b.id)}
                        loading={cancellingBatch === b.id}
                        disabled={b.pending === 0}
                      >
                        <IconX size={14} className="mr-1" /> Cancel All
                      </Button>
                    </div>
                    {isExpanded && b.entries && (
                      <div className="border-t border-border">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-bg-alt/30 border-b border-border">
                              <th className="px-3 py-1.5 text-left font-medium text-text-secondary">Client</th>
                              <th className="px-3 py-1.5 text-left font-medium text-text-secondary">Appt</th>
                              <th className="px-3 py-1.5 text-left font-medium text-text-secondary">Delay</th>
                              <th className="px-3 py-1.5 text-left font-medium text-text-secondary">Status</th>
                              <th className="px-3 py-1.5 w-16" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {b.entries.map((entry, i) => {
                              const client = clientMap[entry.clientId];
                              const isCancellable = entry.status === "pending" || entry.status === "consent_pending";
                              return (
                                <tr key={i} className="hover:bg-bg-alt/30">
                                  <td className="px-3 py-1.5 text-text">{client?.name || entry.clientId}</td>
                                  <td className="px-3 py-1.5 text-text-secondary">{entry.appointmentTime}</td>
                                  <td className="px-3 py-1.5 text-text-secondary">{entry.sendAfterMinutes}m</td>
                                  <td className="px-3 py-1.5">{statusBadge(entry.status)}</td>
                                  <td className="px-3 py-1.5 text-right">
                                    {isCancellable && (
                                      <button
                                        onClick={() => cancelEntry(b.id, i)}
                                        disabled={cancellingEntry === `${b.id}:${i}`}
                                        className="text-xs text-error hover:text-red-700 transition-colors disabled:opacity-50"
                                      >
                                        Cancel
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {/* Batch history */}
      {batchQueue.length > 0 && (
        <Card>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-text">Scheduled Batches</h3>
              <button onClick={loadBatches} className="p-1 text-text-secondary hover:text-text transition-colors" title="Refresh">
                <IconRefresh size={16} />
              </button>
            </div>
            <div className="space-y-2">
              {batchQueue.map((b) => (
                <div key={b.id} className="flex items-center gap-3 px-3 py-2 bg-bg-alt/50 rounded-lg text-sm">
                  <span className="font-medium text-text min-w-[90px]">{b.date}</span>
                  {b.templateName && <Badge variant="default">{b.templateName}</Badge>}
                  <div className="flex items-center gap-2 ml-auto">
                    <Badge variant="success">{b.sent} sent</Badge>
                    {b.failed > 0 && <Badge variant="error">{b.failed} failed</Badge>}
                    {b.expired > 0 && <Badge variant="error">{b.expired} expired</Badge>}
                    {b.cancelled > 0 && <Badge variant="default">{b.cancelled} cancelled</Badge>}
                    {b.pending > 0 && <Badge variant="warning">{b.pending} pending</Badge>}
                    {!b.complete && <span className="text-xs text-primary animate-pulse">Processing...</span>}
                    {b.complete && <span className="text-xs text-green-600">Complete</span>}
                  </div>
                  <div className="w-24">
                    <div className="w-full bg-bg-alt rounded-full h-1.5">
                      <div
                        className="bg-primary rounded-full h-1.5 transition-all duration-500"
                        style={{ width: `${b.total > 0 ? ((b.sent + b.failed + b.expired + b.cancelled) / b.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Schedule new batch */}
      <Card>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <Select
              label="Survey Template"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              options={templates.map((t) => ({ value: t.id, label: t.name }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Input
                label="Client"
                value={clientSearch}
                onChange={(e) => {
                  setClientSearch(e.target.value);
                  setSelectedClient("");
                  setShowClientDropdown(true);
                }}
                onFocus={() => setShowClientDropdown(true)}
                placeholder="Type to search..."
              />
              {showClientDropdown && clientSearch && filteredClients.length > 0 && (
                <div className="absolute z-10 left-0 right-0 top-full mt-1 bg-bg border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                  {filteredClients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedClient(c.id);
                        setClientSearch(c.name);
                        setShowClientDropdown(false);
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-bg-alt transition-colors flex items-center justify-between gap-2"
                    >
                      <span className={c.smsApproved ? "text-text" : "text-text-secondary"}>{c.name}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        {c.smsApproved ? (
                          <span className="inline-flex items-center gap-0.5 text-xs text-green-700"><IconCheck size={12} /> SMS</span>
                        ) : (
                          <span className="text-xs text-text-secondary/50">No SMS</span>
                        )}
                        {c.lastSurveySentAt && (
                          <span className="text-xs text-text-secondary">Last: {formatDate(c.lastSurveySentAt)}</span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {showClientDropdown && clientSearch && filteredClients.length === 0 && (
                <div className="absolute z-10 left-0 right-0 top-full mt-1 bg-bg border border-border rounded-lg shadow-lg px-3 py-2 text-sm text-text-secondary">
                  No clients found
                </div>
              )}
            </div>
            <Input label="Appt Time" type="time" value={appointmentTime} onChange={(e) => setAppointmentTime(e.target.value)} />
            <Input label="Delay (min)" type="number" value={delay} onChange={(e) => setDelay(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={addEntry} size="sm" disabled={!selectedClient || !appointmentTime}>
              <IconPlus size={16} className="mr-1" /> Add to Batch
            </Button>
            <Button variant="secondary" onClick={addAllApproved} size="sm" disabled={!appointmentTime}>
              <IconUsers size={16} className="mr-1" /> Add All Approved ({approvedClients.length})
            </Button>
          </div>
        </div>
      </Card>

      {entries.length > 0 && (
        <>
          <Table headers={["Client", "SMS", "Last Survey", "Appt Time", "Send After", ""]}>
            {entries.map((e, i) => (
              <tr key={i} className="hover:bg-bg-alt">
                <td className="px-4 py-3 text-sm">{e.clientName}</td>
                <td className="px-4 py-3 text-sm">
                  {e.smsApproved ? (
                    <span className="inline-flex items-center gap-0.5 text-green-700"><IconCheck size={14} /></span>
                  ) : (
                    <span className="text-amber-600 text-xs font-medium">Not approved</span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-text-secondary">
                  {clientMap[e.clientId]?.lastSurveySentAt ? formatDate(clientMap[e.clientId].lastSurveySentAt!) : "—"}
                </td>
                <td className="px-4 py-3 text-sm">{e.appointmentTime}</td>
                <td className="px-4 py-3 text-sm">{e.sendAfterMinutes} min</td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => removeEntry(i)} className="text-text-secondary hover:text-error">
                    <IconTrash size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </Table>
          {entries.some((e) => !e.smsApproved) && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              <IconInfoCircle size={16} className="shrink-0 mt-0.5" />
              <span>{entries.filter((e) => !e.smsApproved).length} client{entries.filter((e) => !e.smsApproved).length !== 1 ? "s" : ""} in this batch {entries.filter((e) => !e.smsApproved).length !== 1 ? "are" : "is"} not SMS-approved and will not receive a text.</span>
            </div>
          )}
          <Button onClick={submitBatch} loading={loading} disabled={!templateId}>
            <IconCalendarEvent size={16} className="mr-2" /> Schedule {entries.length} Surveys
          </Button>
        </>
      )}
    </div>
  );
}
