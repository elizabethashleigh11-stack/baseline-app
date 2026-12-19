"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase/client";
import styles from "@/app/parent-portal/expenses/expenses.module.css";

const EXPENSE_COLUMNS =
  "id,connection_id,submitted_by,receiver_id,child_name,category,expense_date,amount_cents,currency,submitter_share_cents,receiver_share_cents,split_percent,receipt_path,status,paid_at,sla_due_at,revision_reason,submitted_to_mediation_at,created_at";
const PAGE_SIZE = 1000;
const ADD_CHILD_OPTION = "__add_child_name__";
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const CATEGORIES = [
  "Medical",
  "Extracurricular",
  "Education",
  "Childcare",
  "Other",
] as const;
const REVISION_REASONS = [
  "Receipt Unclear",
  "Incorrect Split Percentage",
  "Missing Expense Date",
  "Duplicate Entry",
] as const;
const SPLIT_OPTIONS = [
  { percent: 50, label: "50/50" },
  { percent: 60, label: "60/40" },
  { percent: 70, label: "70/30" },
  { percent: 80, label: "80/20" },
  { percent: 100, label: "100/0" },
] as const;

type ExpenseCategory = (typeof CATEGORIES)[number];
type RevisionReason = (typeof REVISION_REASONS)[number];
type ExpenseStatus =
  | "pending"
  | "approved"
  | "disputed"
  | "revision_requested"
  | "mediation"
  | "paid";
type DatePreset = "30" | "90" | "all" | "custom";

type ExpenseRecord = {
  id: string;
  connection_id: string | null;
  submitted_by: string;
  receiver_id: string | null;
  child_name: string | null;
  category: ExpenseCategory | null;
  expense_date: string;
  amount_cents: number;
  currency: string;
  submitter_share_cents: number;
  receiver_share_cents: number;
  split_percent: number;
  receipt_path: string | null;
  status: ExpenseStatus;
  paid_at: string | null;
  sla_due_at: string;
  revision_reason: RevisionReason | null;
  submitted_to_mediation_at: string | null;
  created_at: string;
};

type ExpenseForm = {
  childName: string;
  category: ExpenseCategory | "";
  expenseDate: string;
  totalAmount: string;
  splitPercent: number;
  receiptPath: string | null;
};

function isExpenseCategory(value: string): value is ExpenseCategory {
  return CATEGORIES.some((category) => category === value);
}

function isRevisionReason(value: string): value is RevisionReason {
  return REVISION_REASONS.some((reason) => reason === value);
}

function localDateString(date: Date) {
  return date.toISOString().slice(0, 10);
}

function daysAgoDate(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return localDateString(date);
}

function todayDate() {
  return localDateString(new Date());
}

function formatMoney(cents: number) {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

function formatDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function makeUuid() {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("Secure random UUID generation is not available.");
  }

  if (typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
    .slice(6, 8)
    .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

function isEditableStatus(status: ExpenseStatus) {
  return status === "pending" || status === "revision_requested";
}

function statusText(status: ExpenseStatus) {
  switch (status) {
    case "revision_requested":
    case "disputed":
      return "Revision requested";
    case "mediation":
      return "Submitted to mediation";
    case "approved":
      return "Approved";
    case "paid":
      return "Paid";
    default:
      return "Pending";
  }
}

function sortExpenses(expenses: ExpenseRecord[]) {
  return [...expenses].sort(
    (first, second) =>
      second.expense_date.localeCompare(first.expense_date) ||
      second.created_at.localeCompare(first.created_at)
  );
}

function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      aria-live="assertive"
      className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
    >
      {children}
    </p>
  );
}

function SlaBadge({
  expense,
  now,
}: {
  expense: ExpenseRecord;
  now: number;
}) {
  if (expense.status === "paid") {
    return (
      <span className="inline-flex rounded-full bg-navy-blue px-3 py-1 text-xs font-semibold text-crisp-white">
        Paid · {formatDate(expense.paid_at)}
      </span>
    );
  }

  const remaining = new Date(expense.sla_due_at).getTime() - now;
  if (remaining <= 0) {
    return (
      <span className="inline-flex rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">
        Overdue (SLA Missed)
      </span>
    );
  }

  const days = Math.ceil(remaining / 86_400_000);
  if (remaining <= 3 * 86_400_000) {
    return (
      <span className="inline-flex rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-900">
        Warning · {days} {days === 1 ? "day" : "days"} remaining
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-900">
      Active · {days} {days === 1 ? "day" : "days"} remaining
    </span>
  );
}

export default function ExpenseLedger({
  userId,
  connectionId,
  receiverId,
}: {
  userId: string;
  connectionId: string | null;
  receiverId: string | null;
}) {
  const router = useRouter();
  const childNameInputRef = useRef<HTMLInputElement>(null);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [childNames, setChildNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [startDate, setStartDate] = useState(() => daysAgoDate(29));
  const [endDate, setEndDate] = useState(() => todayDate());
  const [datePreset, setDatePreset] = useState<DatePreset>("30");
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(
    null
  );
  const [form, setForm] = useState<ExpenseForm>({
    childName: "",
    category: "",
    expenseDate: todayDate(),
    totalAmount: "",
    splitPercent: 50,
    receiptPath: null,
  });
  const [addingChildName, setAddingChildName] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newUploadedPath, setNewUploadedPath] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [busyExpenseId, setBusyExpenseId] = useState<string | null>(null);
  const [revisionReasonByExpense, setRevisionReasonByExpense] = useState<
    Record<string, RevisionReason | "">
  >({});
  const [openRevisionExpenseId, setOpenRevisionExpenseId] = useState<
    string | null
  >(null);

  const [receiptPreview, setReceiptPreview] = useState<{
    url: string;
    path: string;
  } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareError, setShareError] = useState("");

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (addingChildName) childNameInputRef.current?.focus();
  }, [addingChildName]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;

    async function loadChildNames() {
      try {
        const client = getSupabaseClient();
        const names: string[] = [];
        let offset = 0;
        while (true) {
          const { data, error } = await client
            .from("expenses")
            .select("child_name")
            .or(`submitted_by.eq.${userId},receiver_id.eq.${userId}`)
            .not("child_name", "is", null)
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);
          if (error) throw error;

          const page = data ?? [];
          for (const row of page) {
            if (
              typeof row.child_name === "string" &&
              row.child_name.trim().length > 0
            ) {
              names.push(row.child_name.trim());
            }
          }
          if (page.length < PAGE_SIZE) break;
          offset += PAGE_SIZE;
        }

        if (!cancelled) {
          const uniqueNames = new Map<string, string>();
          for (const name of names) {
            const key = name.toLocaleLowerCase();
            if (!uniqueNames.has(key)) uniqueNames.set(key, name);
          }
          setChildNames(Array.from(uniqueNames.values()).sort());
        }
      } catch (error) {
        console.error("Could not load child names from Supabase.", error);
        if (!cancelled) {
          setPageError("Child names could not be loaded from your expense ledger.");
        }
      }
    }

    void loadChildNames();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    const invalidRange =
      startDate !== "" && endDate !== "" && startDate > endDate;

    if (invalidRange) {
      setLoading(false);
      setExpenses([]);
      return;
    }

    async function loadRange() {
      setLoading(true);
      setPageError("");
      setExpenses([]);
      try {
        const client = getSupabaseClient();
        const allExpenses: ExpenseRecord[] = [];
        let offset = 0;

        while (true) {
          let query = client
            .from("expenses")
            .select(EXPENSE_COLUMNS)
            .order("expense_date", { ascending: false })
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);
          if (startDate) query = query.gte("expense_date", startDate);
          if (endDate) query = query.lte("expense_date", endDate);

          const { data, error } = await query.returns<ExpenseRecord[]>();
          if (error) throw error;
          const page = data ?? [];
          allExpenses.push(...page);
          if (page.length < PAGE_SIZE) break;
          offset += PAGE_SIZE;
        }

        if (!cancelled) setExpenses(sortExpenses(allExpenses));
      } catch (error) {
        console.error("Could not load the selected expense date range.", error);
        if (!cancelled) {
          setPageError(
            "The selected date range could not be loaded from Supabase. Try again."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadRange();
    return () => {
      cancelled = true;
    };
  }, [endDate, startDate, userId]);

  const invalidDateRange =
    startDate !== "" && endDate !== "" && startDate > endDate;
  const safeNow = now;
  const totalLoggedCents = expenses.reduce(
    (total, expense) => total + expense.amount_cents,
    0
  );
  const coParentShareCents = expenses.reduce(
    (total, expense) => total + expense.receiver_share_cents,
    0
  );
  const paidCents = expenses
    .filter((expense) => expense.status === "paid")
    .reduce((total, expense) => total + expense.receiver_share_cents, 0);
  const outstandingCents = expenses
    .filter((expense) => expense.status !== "paid")
    .reduce((total, expense) => total + expense.receiver_share_cents, 0);
  const overdueCount = expenses.filter(
    (expense) =>
      expense.status !== "paid" &&
      new Date(expense.sla_due_at).getTime() <= safeNow
  ).length;
  const selectedRangeText =
    startDate && endDate
      ? `${formatDate(startDate)} – ${formatDate(endDate)}`
      : startDate
        ? `From ${formatDate(startDate)}`
        : endDate
          ? `Through ${formatDate(endDate)}`
          : "All Time";

  const amountCents = Math.round(Number(form.totalAmount) * 100);
  const yourShareCents =
    Number.isFinite(amountCents) && amountCents > 0
      ? Math.round((amountCents * form.splitPercent) / 100)
      : 0;
  const coParentShareCentsForForm = Math.max(0, amountCents - yourShareCents);

  function showToast(message: string) {
    setToast(message);
  }

  function updateForm(changes: Partial<ExpenseForm>) {
    setForm((current) => ({ ...current, ...changes }));
    setFormError("");
  }

  function choosePreset(preset: Exclude<DatePreset, "custom">) {
    setDatePreset(preset);
    if (preset === "all") {
      setStartDate("");
      setEndDate("");
      return;
    }

    setEndDate(todayDate());
    setStartDate(daysAgoDate(preset === "30" ? 29 : 89));
  }

  function openNewRequest() {
    setEditingExpense(null);
    setForm({
      childName: "",
      category: "",
      expenseDate: todayDate(),
      totalAmount: "",
      splitPercent: 50,
      receiptPath: null,
    });
    setAddingChildName(false);
    setNewUploadedPath(null);
    setFormError("");
    setFormOpen(true);
  }

  function openEditRequest(expense: ExpenseRecord) {
    if (!isEditableStatus(expense.status) || expense.submitted_by !== userId) {
      return;
    }

    setEditingExpense(expense);
    setForm({
      childName: expense.child_name ?? "",
      category: expense.category ?? "Other",
      expenseDate: expense.expense_date,
      totalAmount: (expense.amount_cents / 100).toFixed(2),
      splitPercent: expense.split_percent,
      receiptPath: expense.receipt_path,
    });
    setAddingChildName(false);
    setNewUploadedPath(null);
    setFormError("");
    setFormOpen(true);
  }

  async function removeReceiptFile(path: string) {
    try {
      const { error } = await getSupabaseClient()
        .storage.from("receipts")
        .remove([path]);
      if (error) {
        console.error("Supabase receipt removal failed.", error);
        return false;
      }
      return true;
    } catch (error) {
      console.error("Supabase receipt removal failed.", error);
      return false;
    }
  }

  async function closeExpenseForm() {
    if (saving || uploading) return;
    if (newUploadedPath) {
      if (!(await removeReceiptFile(newUploadedPath))) {
        setPageError(
          "The request was closed, but an unsaved receipt could not be removed."
        );
      }
    }
    setFormOpen(false);
    setEditingExpense(null);
    setNewUploadedPath(null);
    setFormError("");
  }

  async function uploadReceipt(file: File) {
    setFormError("");
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const acceptedTypes: Record<string, string[]> = {
      jpg: ["image/jpeg"],
      jpeg: ["image/jpeg"],
      png: ["image/png"],
      webp: ["image/webp"],
      pdf: ["application/pdf"],
    };
    if (
      !acceptedTypes[extension] ||
      (file.type !== "" && !acceptedTypes[extension].includes(file.type))
    ) {
      setFormError("Choose a JPG, PNG, WebP photo, or PDF receipt.");
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setFormError("Receipts must be 10 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const path = `${userId}/${makeUuid()}.${extension}`;
      const { error } = await getSupabaseClient()
        .storage.from("receipts")
        .upload(path, file, { contentType: file.type || acceptedTypes[extension][0], upsert: false });
      if (error) {
        console.error("Supabase receipt upload failed.", error);
        setFormError("The receipt could not be uploaded. Your expense was not saved.");
        return;
      }

      if (newUploadedPath) {
        if (!(await removeReceiptFile(newUploadedPath))) {
          setPageError(
            "The previous temporary receipt upload could not be removed."
          );
        }
      }
      setNewUploadedPath(path);
      updateForm({ receiptPath: path });
    } catch (error) {
      console.error("Supabase receipt upload failed.", error);
      setFormError("The receipt could not be uploaded. Your expense was not saved.");
    } finally {
      setUploading(false);
    }
  }

  async function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const childName = form.childName.trim();
    if (!childName || childName.length > 80) {
      setFormError("Choose or add a child name of 1–80 characters.");
      return;
    }
    if (!form.category) {
      setFormError("Choose an expense category.");
      return;
    }
    if (!form.expenseDate) {
      setFormError("Choose the expense date.");
      return;
    }
    if (
      !Number.isFinite(amountCents) ||
      amountCents < 1 ||
      amountCents > 2_000_000_000
    ) {
      setFormError("Enter a valid total amount greater than $0.00.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      const client = getSupabaseClient();
      const payload = {
        child_name: childName,
        category: form.category,
        expense_date: form.expenseDate,
        amount_cents: amountCents,
        split_percent: form.splitPercent,
        receipt_path: form.receiptPath,
      };

      if (editingExpense) {
        const { data, error } = await client
          .from("expenses")
          .update({
            ...payload,
            status: "pending",
            revision_reason: null,
          })
          .eq("id", editingExpense.id)
          .select(EXPENSE_COLUMNS)
          .returns<ExpenseRecord[]>()
          .single();
        if (error) throw error;

        setExpenses((current) =>
          sortExpenses(
            current
              .filter((expense) => expense.id !== data.id)
              .concat(
                (!startDate || data.expense_date >= startDate) &&
                  (!endDate || data.expense_date <= endDate)
                  ? [data]
                  : []
              )
          )
        );
        if (
          editingExpense.receipt_path &&
          editingExpense.receipt_path !== form.receiptPath
        ) {
          if (!(await removeReceiptFile(editingExpense.receipt_path))) {
            setPageError(
              "The expense was saved, but its previous receipt could not be removed."
            );
          }
        }
        if (newUploadedPath && newUploadedPath !== form.receiptPath) {
          if (!(await removeReceiptFile(newUploadedPath))) {
            setPageError(
              "The expense was saved, but an unused receipt file could not be removed."
            );
          }
        }
        showToast("Expense request updated.");
      } else {
        const { data, error } = await client
          .from("expenses")
          .insert({
            ...payload,
            connection_id: connectionId,
            receiver_id: receiverId,
            submitted_by: userId,
          })
          .select(EXPENSE_COLUMNS)
          .returns<ExpenseRecord[]>()
          .single();
        if (error) throw error;
        if (
          (!startDate || data.expense_date >= startDate) &&
          (!endDate || data.expense_date <= endDate)
        ) {
          setExpenses((current) => sortExpenses([data, ...current]));
        }
        if (newUploadedPath && newUploadedPath !== form.receiptPath) {
          if (!(await removeReceiptFile(newUploadedPath))) {
            setPageError(
              "The expense was saved, but an unused receipt file could not be removed."
            );
          }
        }
        showToast("Expense request added.");
      }

      const normalizedName = childName.toLocaleLowerCase();
      setChildNames((current) =>
        current.some((name) => name.toLocaleLowerCase() === normalizedName)
          ? current
          : [...current, childName].sort()
      );
      setNewUploadedPath(null);
      setFormOpen(false);
      setEditingExpense(null);
      router.refresh();
    } catch (error) {
      console.error("Supabase expense save failed.", error);
      setFormError(
        "The expense could not be saved to Supabase. Your changes are still here; try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteExpense() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const { data, error } = await getSupabaseClient()
        .from("expenses")
        .delete()
        .eq("id", deleteTarget.id)
        .select("id, receipt_path")
        .single();
      if (error) throw error;

      setExpenses((current) =>
        current.filter((expense) => expense.id !== deleteTarget.id)
      );
      setDeleteTarget(null);
      showToast("Expense request deleted.");
      if (data.receipt_path) {
        if (!(await removeReceiptFile(data.receipt_path))) {
          setPageError(
            "The expense was deleted, but its receipt file could not be removed."
          );
        }
      }
      router.refresh();
    } catch (error) {
      console.error("Supabase expense deletion failed.", error);
      setDeleteError(
        "The expense could not be deleted from Supabase. Please try again."
      );
    } finally {
      setDeleting(false);
    }
  }

  async function submitResponse(
    expense: ExpenseRecord,
    status: "paid" | "revision_requested" | "mediation",
    reason?: RevisionReason
  ) {
    setBusyExpenseId(expense.id);
    setPageError("");
    const payload =
      status === "paid"
        ? {
            status,
            paid_at: new Date().toISOString(),
            revision_reason: null,
            submitted_to_mediation_at: null,
          }
        : status === "revision_requested"
          ? {
              status,
              revision_reason: reason ?? null,
            }
          : {
              status,
              revision_reason: null,
              submitted_to_mediation_at: new Date().toISOString(),
            };

    try {
      const { data, error } = await getSupabaseClient()
        .from("expenses")
        .update(payload)
        .eq("id", expense.id)
        .select(EXPENSE_COLUMNS)
        .returns<ExpenseRecord[]>()
        .single();
      if (error) throw error;

      setExpenses((current) =>
        current.map((record) => (record.id === data.id ? data : record))
      );
      setOpenRevisionExpenseId(null);
      showToast(
        status === "paid"
          ? "Expense marked paid."
          : status === "mediation"
            ? "Expense submitted to mediation."
            : "Revision request submitted."
      );
      router.refresh();
    } catch (error) {
      console.error("Supabase expense response failed.", error);
      setPageError(
        "Your response could not be saved to Supabase. Please try again."
      );
    } finally {
      setBusyExpenseId(null);
    }
  }

  async function openReceipt(path: string) {
    setPageError("");
    try {
      const { data, error } = await getSupabaseClient()
        .storage.from("receipts")
        .createSignedUrl(path, 60);
      if (error) throw error;
      setReceiptPreview({ url: data.signedUrl, path });
    } catch (error) {
      console.error("Could not create a signed receipt preview URL.", error);
      setPageError("The receipt preview could not be opened. Please try again.");
    }
  }

  function getSummaryText() {
    return [
      `Baseline Expense Ledger · ${selectedRangeText}`,
      `Total Logged: ${formatMoney(totalLoggedCents)}`,
      `Co-Parent Share: ${formatMoney(coParentShareCents)}`,
      `Total Paid: ${formatMoney(paidCents)}`,
      `Outstanding Balance: ${formatMoney(outstandingCents)}`,
      `Overdue SLA Count: ${overdueCount}`,
    ].join("\n");
  }

  async function shareSummary() {
    const text = getSummaryText();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Baseline Expense Summary", text });
        showToast("Summary shared.");
        return;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          console.error("Native expense summary sharing failed.", error);
        }
      }
    }
    setShareError("");
    setShareOpen(true);
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(getSummaryText());
      setShareOpen(false);
      showToast("Summary copied to clipboard.");
    } catch (error) {
      console.error("Could not copy the expense summary.", error);
      setShareError(
        "Copying is not available in this browser. You can select and copy the summary below."
      );
    }
  }

  function isResponseEligible(expense: ExpenseRecord) {
    return (
      (expense.receiver_id === userId && expense.connection_id !== null) ||
      (expense.receiver_id === null &&
        expense.connection_id === null &&
        expense.submitted_by === userId)
    );
  }

  return (
    <>
      <section
        className={`${styles.printWhite} space-y-5 rounded-2xl border border-slate-gray/25 bg-crisp-white p-5 shadow-sm sm:p-6`}
      >
        <h2 className={styles.printTitle}>Baseline Expense Ledger</h2>
        {pageError && (
          <div className={styles.noPrint}>
            <ErrorBanner>{pageError}</ErrorBanner>
          </div>
        )}

        <div className={`${styles.noPrint} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h2 className="text-lg font-semibold text-navy-blue">
              Expense requests
            </h2>
            <p className="mt-1 text-sm text-slate-gray">
              {connectionId
                ? "Requests are shared with your active co-parent."
                : "Solo mode is active. New requests are saved privately until a co-parent is linked."}
            </p>
          </div>
          <button
            type="button"
            onClick={openNewRequest}
            className="rounded-xl bg-navy-blue px-5 py-3 text-sm font-semibold text-crisp-white transition hover:bg-navy-blue/90"
          >
            New Request
          </button>
        </div>

        <section
          aria-label="Expense date range summary"
          className={`${styles.printWhite} grid grid-cols-2 gap-3 rounded-xl border border-slate-gray/20 bg-gray-50 p-4 sm:grid-cols-3 lg:grid-cols-5`}
        >
          <p className="col-span-full text-xs font-medium text-slate-gray">
            Selected date range: {selectedRangeText}
          </p>
          <SummaryStat label="Total Logged" value={formatMoney(totalLoggedCents)} />
          <SummaryStat
            label="Co-Parent Share"
            value={formatMoney(coParentShareCents)}
          />
          <SummaryStat label="Total Paid" value={formatMoney(paidCents)} />
          <SummaryStat
            label="Outstanding Balance"
            value={formatMoney(outstandingCents)}
          />
          <SummaryStat label="Overdue SLA Count" value={String(overdueCount)} />
        </section>

        <div className={`${styles.noPrint} flex flex-wrap gap-2`}>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl border border-navy-blue px-4 py-2.5 text-sm font-semibold text-navy-blue transition hover:bg-slate-gray/10"
          >
            Export PDF / Print Ledger
          </button>
          <button
            type="button"
            onClick={() => void shareSummary()}
            className="rounded-xl border border-navy-blue px-4 py-2.5 text-sm font-semibold text-navy-blue transition hover:bg-slate-gray/10"
          >
            Share Summary
          </button>
        </div>

        <div className={`${styles.noPrint} rounded-xl border border-slate-gray/20 p-4`}>
          <div className="flex flex-wrap gap-2" aria-label="Date range presets">
            <PresetButton
              active={datePreset === "30"}
              onClick={() => choosePreset("30")}
            >
              Last 30 Days
            </PresetButton>
            <PresetButton
              active={datePreset === "90"}
              onClick={() => choosePreset("90")}
            >
              Last 90 Days
            </PresetButton>
            <PresetButton
              active={datePreset === "all"}
              onClick={() => choosePreset("all")}
            >
              All Time
            </PresetButton>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-navy-blue">
              Start Date
              <input
                type="date"
                value={startDate}
                onChange={(event) => {
                  setDatePreset("custom");
                  setStartDate(event.target.value);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
              />
            </label>
            <label className="text-sm font-medium text-navy-blue">
              End Date
              <input
                type="date"
                value={endDate}
                onChange={(event) => {
                  setDatePreset("custom");
                  setEndDate(event.target.value);
                }}
                className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
              />
            </label>
          </div>
          {invalidDateRange && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              Start Date must be on or before End Date.
            </p>
          )}
        </div>

        {loading ? (
          <p role="status" className="py-8 text-center text-sm text-slate-gray">
            Loading selected expense range…
          </p>
        ) : expenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-gray/40 p-8 text-center">
            <p className="font-semibold text-navy-blue">No expenses in this range</p>
            <p className="mt-1 text-sm text-slate-gray">
              Add a structured request to start your ledger.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {expenses.map((expense) => {
              const isOwner = expense.submitted_by === userId;
              const receiptPath = expense.receipt_path;
              const canEdit = isOwner && isEditableStatus(expense.status);
              const canDelete = isOwner && expense.status === "pending";
              const canRespond =
                isResponseEligible(expense) &&
                isEditableStatus(expense.status);
              const revisionReason = revisionReasonByExpense[expense.id] ?? "";
              const remaining = new Date(expense.sla_due_at).getTime() - safeNow;
              const isOverdue =
                expense.status !== "paid" && remaining <= 0;

              return (
                <article
                  key={expense.id}
                  className={`${styles.expenseRow} rounded-xl border border-slate-gray/20 bg-crisp-white p-4 sm:p-5`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => openEditRequest(expense)}
                        aria-label={`Edit request for ${
                          expense.child_name ?? "this child"
                        }`}
                        className="min-w-0 text-left"
                      >
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-gray">
                          {formatDate(expense.expense_date)} ·{" "}
                          {expense.category ?? "Legacy expense"}
                        </p>
                        <h3 className="mt-1 break-words text-lg font-semibold text-navy-blue">
                          {expense.child_name ?? "Child name not recorded"}
                        </h3>
                      </button>
                    ) : (
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-gray">
                          {formatDate(expense.expense_date)} ·{" "}
                          {expense.category ?? "Legacy expense"}
                        </p>
                        <h3 className="mt-1 break-words text-lg font-semibold text-navy-blue">
                          {expense.child_name ?? "Child name not recorded"}
                        </h3>
                      </div>
                    )}
                    <SlaBadge expense={expense} now={safeNow} />
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <AmountDetail
                      label="Total"
                      value={formatMoney(expense.amount_cents)}
                    />
                    <AmountDetail
                      label="Submitter Share"
                      value={formatMoney(expense.submitter_share_cents)}
                    />
                    <AmountDetail
                      label="Co-Parent Share"
                      value={formatMoney(expense.receiver_share_cents)}
                    />
                    <AmountDetail
                      label="Status"
                      value={statusText(expense.status)}
                    />
                  </dl>

                  {expense.revision_reason && (
                    <p className="mt-3 text-sm text-slate-gray">
                      Revision reason:{" "}
                      <strong className="text-navy-blue">
                        {expense.revision_reason}
                      </strong>
                    </p>
                  )}
                  {isOverdue && (
                    <p className="mt-2 text-xs text-slate-gray">
                      Response due {formatDate(expense.sla_due_at)}
                    </p>
                  )}

                  <div className={`${styles.noPrint} mt-4 flex flex-wrap items-center gap-2`}>
                    {receiptPath && (
                      <button
                        type="button"
                        onClick={() => void openReceipt(receiptPath)}
                        className="rounded-lg border border-slate-gray/40 px-3 py-2 text-sm font-semibold text-navy-blue hover:bg-slate-gray/10"
                      >
                        Preview Receipt
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditRequest(expense)}
                        className="rounded-lg border border-navy-blue px-3 py-2 text-sm font-semibold text-navy-blue hover:bg-slate-gray/10"
                      >
                        Edit Request
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError("");
                          setDeleteTarget(expense);
                        }}
                        className="rounded-lg border border-slate-gray/40 px-3 py-2 text-sm font-semibold text-navy-blue hover:bg-slate-gray/10"
                      >
                        Cancel / Delete
                      </button>
                    )}
                    {canRespond && (
                      <>
                        <button
                          type="button"
                          disabled={busyExpenseId === expense.id}
                          onClick={() =>
                            void submitResponse(expense, "paid")
                          }
                          className="rounded-lg bg-navy-blue px-3 py-2 text-sm font-semibold text-crisp-white hover:bg-navy-blue/90 disabled:opacity-60"
                        >
                          Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={busyExpenseId === expense.id}
                          onClick={() =>
                            setOpenRevisionExpenseId((current) =>
                              current === expense.id ? null : expense.id
                            )
                          }
                          className="rounded-lg border border-navy-blue px-3 py-2 text-sm font-semibold text-navy-blue hover:bg-slate-gray/10 disabled:opacity-60"
                        >
                          Request Revision
                        </button>
                        <button
                          type="button"
                          disabled={busyExpenseId === expense.id}
                          onClick={() =>
                            void submitResponse(expense, "mediation")
                          }
                          className="rounded-lg border border-slate-gray/40 px-3 py-2 text-sm font-semibold text-navy-blue hover:bg-slate-gray/10 disabled:opacity-60"
                        >
                          Submit to Mediation
                        </button>
                      </>
                    )}
                  </div>

                  {canRespond && openRevisionExpenseId === expense.id && (
                    <div className={`${styles.noPrint} mt-3 grid gap-2 rounded-xl border border-slate-gray/20 bg-gray-50 p-3 sm:grid-cols-[1fr_auto]`}>
                      <label className="text-sm font-medium text-navy-blue">
                        Revision reason
                        <select
                          value={revisionReason}
                          onChange={(event) =>
                            setRevisionReasonByExpense((current) => ({
                              ...current,
                              [expense.id]: isRevisionReason(event.target.value)
                                ? event.target.value
                                : "",
                            }))
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                        >
                          <option value="">Choose a reason</option>
                          {REVISION_REASONS.map((reason) => (
                            <option key={reason} value={reason}>
                              {reason}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={!revisionReason || busyExpenseId === expense.id}
                        onClick={() => {
                          if (revisionReason) {
                            void submitResponse(
                              expense,
                              "revision_requested",
                              revisionReason
                            );
                          }
                        }}
                        className="self-end rounded-lg bg-navy-blue px-4 py-2.5 text-sm font-semibold text-crisp-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Submit Revision Request
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {toast && (
        <p
          role="status"
          className={`${styles.noPrint} fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-navy-blue px-4 py-3 text-sm font-semibold text-crisp-white shadow-lg`}
        >
          {toast}
        </p>
      )}

      {formOpen && (
        <div
          className={`${styles.noPrint} fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-navy-blue/50 p-0 backdrop-blur-sm sm:items-center sm:p-4`}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) void closeExpenseForm();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="expense-form-title"
            className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-crisp-white p-5 pb-24 shadow-2xl sm:rounded-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="expense-form-title"
                  className="text-xl font-semibold text-navy-blue"
                >
                  {editingExpense ? "Edit Expense Request" : "New Request"}
                </h2>
                <p className="mt-1 text-sm text-slate-gray">
                  Structured inputs only; free-text details are not accepted.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void closeExpenseForm()}
                disabled={saving || uploading}
                aria-label="Close expense form"
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-gray hover:bg-slate-gray/10"
              >
                Close
              </button>
            </div>

            <form className="mt-5 space-y-4" onSubmit={saveExpense}>
              <label className="block text-sm font-medium text-navy-blue">
                Child Name
                {!addingChildName ? (
                  <select
                    value={form.childName}
                    onChange={(event) => {
                      if (event.target.value === ADD_CHILD_OPTION) {
                        setAddingChildName(true);
                        updateForm({ childName: "" });
                      } else {
                        updateForm({ childName: event.target.value });
                      }
                    }}
                    required
                    className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2.5 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                  >
                    <option value="">Choose a child</option>
                    {childNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    <option value={ADD_CHILD_OPTION}>+ Add Child Name</option>
                  </select>
                ) : (
                  <span className="mt-1 flex flex-wrap gap-2">
                    <input
                      ref={childNameInputRef}
                      type="text"
                      value={form.childName}
                      maxLength={80}
                      autoComplete="off"
                      onChange={(event) =>
                        updateForm({ childName: event.target.value })
                      }
                      placeholder="Child's short name"
                      className="min-w-0 flex-1 rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2.5 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setAddingChildName(false);
                        updateForm({ childName: "" });
                      }}
                      className="rounded-lg border border-slate-gray/40 px-3 py-2 text-sm font-semibold text-navy-blue"
                    >
                      Saved names
                    </button>
                  </span>
                )}
              </label>

              <label className="block text-sm font-medium text-navy-blue">
                Expense Category
                <select
                  value={form.category}
                  required
                  onChange={(event) =>
                    updateForm({
                      category: isExpenseCategory(event.target.value)
                        ? event.target.value
                        : "",
                    })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2.5 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                >
                  <option value="">Choose a category</option>
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-navy-blue">
                Expense Date
                <input
                  type="date"
                  value={form.expenseDate}
                  required
                  onChange={(event) =>
                    updateForm({ expenseDate: event.target.value })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2.5 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                />
              </label>

              <label className="block text-sm font-medium text-navy-blue">
                Total Amount ($)
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={form.totalAmount}
                  required
                  onChange={(event) =>
                    updateForm({ totalAmount: event.target.value })
                  }
                  placeholder="0.00"
                  className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2.5 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                />
              </label>

              <label className="block text-sm font-medium text-navy-blue">
                Split Percentage
                <select
                  value={form.splitPercent}
                  onChange={(event) =>
                    updateForm({ splitPercent: Number(event.target.value) })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2.5 text-base text-navy-blue outline-none focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
                >
                  {SPLIT_OPTIONS.map((option) => (
                    <option key={option.percent} value={option.percent}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <div
                aria-live="polite"
                className="grid gap-2 rounded-xl border border-slate-gray/20 bg-gray-50 p-4 sm:grid-cols-2"
              >
                <p className="text-sm font-semibold text-navy-blue">
                  Your Share: {formatMoney(yourShareCents)}
                </p>
                <p className="text-sm font-semibold text-navy-blue">
                  Co-Parent Share: {formatMoney(coParentShareCentsForForm)}
                </p>
              </div>

              <div>
                <label
                  htmlFor="expense-receipt"
                  className="block text-sm font-medium text-navy-blue"
                >
                  Receipt Upload
                </label>
                <input
                  id="expense-receipt"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  disabled={uploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void uploadReceipt(file);
                  }}
                  className="mt-1 block w-full rounded-lg border border-slate-gray/40 bg-crisp-white px-3 py-2 text-base text-navy-blue file:mr-3 file:rounded-md file:border-0 file:bg-gray-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-navy-blue sm:text-sm"
                />
                <p className="mt-1 text-xs text-slate-gray">
                  JPG, PNG, WebP, or PDF · maximum 10 MB
                </p>
                {uploading && (
                  <div
                    role="status"
                    className="mt-3 flex items-center gap-3 text-sm text-navy-blue"
                  >
                    <progress
                      aria-label="Receipt upload in progress"
                      className="h-2 w-24 accent-navy-blue"
                    />
                    Uploading receipt…
                  </div>
                )}
                {form.receiptPath && !uploading && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-gray">
                      Receipt attached
                    </span>
                    <button
                      type="button"
                      onClick={() => updateForm({ receiptPath: null })}
                      className="text-xs font-semibold text-navy-blue underline"
                    >
                      Remove receipt
                    </button>
                  </div>
                )}
              </div>

              {formError && <ErrorBanner>{formError}</ErrorBanner>}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void closeExpenseForm()}
                  disabled={saving || uploading}
                  className="rounded-xl border border-slate-gray/40 px-4 py-3 text-sm font-semibold text-navy-blue disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="rounded-xl bg-navy-blue px-5 py-3 text-sm font-semibold text-crisp-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving
                    ? "Saving…"
                    : editingExpense
                      ? "Save Changes"
                      : "Submit Request"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteTarget && (
        <ConfirmationDialog
          title="Delete expense request?"
          description="This removes the pending request from your ledger. This action cannot be undone."
          busy={deleting}
          errorMessage={deleteError}
          onCancel={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          onConfirm={() => void deleteExpense()}
        />
      )}

      {receiptPreview && (
        <div
          className={`${styles.noPrint} fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-navy-blue/50 p-0 backdrop-blur-sm sm:items-center sm:p-4`}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setReceiptPreview(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-preview-title"
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-t-2xl bg-crisp-white p-5 pb-24 shadow-2xl sm:rounded-2xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="receipt-preview-title" className="font-semibold text-navy-blue">
                Receipt Preview
              </h2>
              <button
                type="button"
                onClick={() => setReceiptPreview(null)}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-gray hover:bg-slate-gray/10"
              >
                Close
              </button>
            </div>
            <a
              href={receiptPreview.url}
              target="_blank"
              rel="noreferrer"
              className="mt-3 self-start text-sm font-semibold text-navy-blue underline"
            >
              Open receipt in a new tab
            </a>
            <div className="mt-3 min-h-0 flex-1 overflow-auto rounded-lg border border-slate-gray/20 bg-gray-50">
              {receiptPreview.path.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  title="PDF receipt preview"
                  src={receiptPreview.url}
                  className="h-[65dvh] w-full"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={receiptPreview.url}
                  alt="Uploaded expense receipt"
                  className="mx-auto max-h-[65dvh] max-w-full object-contain"
                />
              )}
            </div>
          </section>
        </div>
      )}

      {shareOpen && (
        <div
          className={`${styles.noPrint} fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-navy-blue/50 p-0 backdrop-blur-sm sm:items-center sm:p-4`}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShareOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-summary-title"
            className="w-full max-w-lg rounded-t-2xl bg-crisp-white p-5 pb-24 shadow-2xl sm:rounded-2xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="share-summary-title"
                className="text-lg font-semibold text-navy-blue"
              >
                Share Summary
              </h2>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-gray hover:bg-slate-gray/10"
              >
                Close
              </button>
            </div>
            <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-gray/20 bg-gray-50 p-4 text-sm text-navy-blue">
              {getSummaryText()}
            </pre>
            {shareError && <p role="alert" className="mt-3 text-sm text-red-700">{shareError}</p>}
            <button
              type="button"
              onClick={() => void copySummary()}
              className="mt-4 w-full rounded-xl bg-navy-blue px-4 py-3 text-sm font-semibold text-crisp-white"
            >
              Copy Summary
            </button>
          </section>
        </div>
      )}
    </>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-gray">
        {label}
      </p>
      <p className="mt-1 break-words text-lg font-semibold text-navy-blue">
        {value}
      </p>
    </div>
  );
}

function AmountDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-gray">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-navy-blue">
        {value}
      </dd>
    </div>
  );
}

function PresetButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-2 text-sm font-semibold transition ${
        active
          ? "border-navy-blue bg-navy-blue text-crisp-white"
          : "border-slate-gray/40 text-navy-blue hover:bg-slate-gray/10"
      }`}
    >
      {children}
    </button>
  );
}

function ConfirmationDialog({
  title,
  description,
  busy,
  errorMessage,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  busy: boolean;
  errorMessage: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className={`${styles.noPrint} fixed inset-0 z-[60] flex items-end justify-center bg-navy-blue/50 p-0 backdrop-blur-sm sm:items-center sm:p-4`}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmation-title"
        className="w-full max-w-md rounded-t-2xl bg-crisp-white p-5 pb-24 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <h2 id="confirmation-title" className="text-lg font-semibold text-navy-blue">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-gray">
          {description}
        </p>
        {errorMessage && (
          <div className="mt-4">
            <ErrorBanner>{errorMessage}</ErrorBanner>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-slate-gray/40 px-4 py-3 text-sm font-semibold text-navy-blue disabled:opacity-60"
          >
            Keep Request
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-xl bg-navy-blue px-4 py-3 text-sm font-semibold text-crisp-white disabled:opacity-60"
          >
            {busy ? "Deleting…" : "Delete Request"}
          </button>
        </div>
      </section>
    </div>
  );
}
