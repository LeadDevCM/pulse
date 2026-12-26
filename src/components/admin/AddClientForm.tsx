"use client";

import { useState, useEffect } from "react";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import { IconCheck } from "@tabler/icons-react";

interface AddClientFormProps {
  onSuccess: () => void;
}

export default function AddClientForm({ onSuccess }: AddClientFormProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [clinicianId, setClinicianId] = useState("");
  const [smsApproved, setSmsApproved] = useState(false);
  const [clinicians, setClinicians] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/clinicians")
      .then((r) => r.json())
      .then((data) => setClinicians(data.clinicians || []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName || !lastName || !phone || !clinicianId) return;

    setLoading(true);
    setError("");

    const res = await fetch("/api/admin/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName, lastName, phone, clinicianId, smsApproved }),
    });

    if (res.ok) {
      onSuccess();
    } else {
      const data = await res.json().catch(() => null);
      if (data?.error === "invalid_phone") {
        setError("Invalid phone number. Use E.164 format (e.g. +14355551234).");
      } else if (data?.error === "missing_fields") {
        setError("First name, last name, and phone are required.");
      } else {
        setError("Failed to add client.");
      }
    }
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Input label="First Name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
        <Input label="Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
      </div>
      <Input label="Phone (E.164)" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+14355551234" required />
      <Select
        label="Clinician"
        value={clinicianId}
        onChange={(e) => setClinicianId(e.target.value)}
        options={[
          { value: "", label: "Select clinician..." },
          ...clinicians.map((c) => ({ value: c.id, label: c.name })),
        ]}
      />
      <label className="flex items-center gap-3 cursor-pointer group">
        <button
          type="button"
          onClick={() => setSmsApproved(!smsApproved)}
          className={`inline-flex items-center justify-center w-6 h-6 rounded border transition-colors ${smsApproved ? "bg-green-100 border-green-400 text-green-700" : "bg-white border-border text-transparent group-hover:border-border-dark"}`}
        >
          {smsApproved && <IconCheck size={14} />}
        </button>
        <span className="text-sm text-text">Approved for text messages</span>
      </label>
      {error && <p className="text-sm text-error">{error}</p>}
      <Button type="submit" loading={loading} className="w-full">Add Client</Button>
    </form>
  );
}
