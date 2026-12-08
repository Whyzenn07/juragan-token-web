"use client";

import { useState } from "react";
import { GATEWAY_BASE_URL, GATEWAY_ORIGIN, modelsCatalog } from "@/data/catalog";

type ProtocolId = "openai" | "anthropic" | "gemini";
type FormatId = "cli" | "curl" | "python" | "typescript" | "javascript";
type OsChoice = "ps" | "cmd" | "unix";

export type KeyQuickStartWorkbenchProps = {
  scopeId: string;
  apiKey: string;
  defaultModelId?: string;
  keyLabel?: string;
  onKeyCopied?: (message: string) => void;
};

const POPULAR_IDS = [
  "claude-sonnet-5-5",
  "claude-opus-5-5",
  "gpt-6.2-astra",
  "gpt-6.1-sol",
  "gemini-4-carbon",
  "gemini-3.8-flash",
  "deepseek-v4.1-flash",
  "qwen3-coder-3.8-27b",
];

function inferProtocolFromModel(modelId?: string): ProtocolId {
  const m = (modelId || "").toLowerCase();
  if (m.includes("claude")) return "anthropic";
  if (m.includes("gemini")) return "gemini";
  return "openai";
}

function maskPlaintextKey(raw: string): string {
  const clean = (raw || "").trim();
  if (clean.length <= 16) return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
  return `${clean.slice(0, 12)}••••••••••••••••${clean.slice(-4)}`;
}

function defaultModelForProtocol(protocol: ProtocolId): string {
  if (protocol === "anthropic") return "claude-sonnet-5-5";
  if (protocol === "gemini") return "gemini-3.8-flash";
  return "gpt-6.2-astra";
}

async function copyToClipboardSafe(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function buildWorkbenchCode(input: {
  protocol: ProtocolId;
  format: FormatId;
  os: OsChoice;
  modelId: string;
  keyValue: string;
}): { title: string; code: string; hint: string } {
  const { protocol, format, os, modelId, keyValue } = input;

  if (format === "cli") {
    if (protocol === "anthropic") {
      if (os === "ps") {
        return {
          title: "Windows PowerShell · Claude Code CLI",
          code: `# Install sekali (jika perintah claude belum dikenali):\n# npm install -g @anthropic-ai/claude-code\n$env:ANTHROPIC_BASE_URL = "${GATEWAY_ORIGIN}"\n$env:ANTHROPIC_AUTH_TOKEN = "${keyValue}"\n$env:ANTHROPIC_API_KEY = "${keyValue}"\n$env:ANTHROPIC_SMALL_FAST_MODEL = "claude-haiku-4-5"\n$env:CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1"\nclaude --model ${modelId}`,
          hint: "Salin ke PowerShell lalu tekan Enter (mendukung /v1/messages, count_tokens & anthropic-beta). Belum install Claude CLI? Gunakan tab curl untuk uji langsung.",
        };
      }
      if (os === "cmd") {
        return {
          title: "Windows CMD · Claude Code CLI",
          code: `rem Install sekali (jika perintah claude belum dikenali):\nrem npm install -g @anthropic-ai/claude-code\nset "ANTHROPIC_BASE_URL=${GATEWAY_ORIGIN}"\nset "ANTHROPIC_AUTH_TOKEN=${keyValue}"\nset "ANTHROPIC_API_KEY=${keyValue}"\nset "ANTHROPIC_SMALL_FAST_MODEL=claude-haiku-4-5"\nset "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1"\nclaude --model ${modelId}`,
          hint: "Sintaks CMD aman (tanpa < >) dengan dukungan penuh /v1/messages & count_tokens. Belum install Claude CLI? Gunakan tab curl.",
        };
      }
      return {
        title: "macOS / Linux · Claude Code CLI",
        code: `# Install sekali: npm install -g @anthropic-ai/claude-code\nexport ANTHROPIC_BASE_URL="${GATEWAY_ORIGIN}"\nexport ANTHROPIC_AUTH_TOKEN="${keyValue}"\nexport ANTHROPIC_API_KEY="${keyValue}"\nexport ANTHROPIC_SMALL_FAST_MODEL="claude-haiku-4-5"\nexport CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1"\nclaude --model ${modelId}`,
        hint: "Berjalan langsung di Terminal macOS (zsh) atau Linux (bash) melalui /v1/messages dan /v1/messages/count_tokens.",
      };
    }

    if (protocol === "gemini") {
      if (os === "ps") {
        return {
          title: "Windows PowerShell · Gemini CLI",
          code: `# Install sekali (jika perintah gemini belum dikenali):\n# npm install -g @google/gemini-cli\n$env:GOOGLE_GEMINI_BASE_URL = "${GATEWAY_ORIGIN}"\n$env:GEMINI_API_KEY         = "${keyValue}"\ngemini -m ${modelId}`,
          hint: "Salin ke PowerShell lalu tekan Enter (install: npm i -g @google/gemini-cli).",
        };
      }
      if (os === "cmd") {
        return {
          title: "Windows CMD · Gemini CLI",
          code: `rem Install sekali (jika perintah gemini belum dikenali):\nrem npm install -g @google/gemini-cli\nset "GOOGLE_GEMINI_BASE_URL=${GATEWAY_ORIGIN}"\nset "GEMINI_API_KEY=${keyValue}"\ngemini -m ${modelId}`,
          hint: "Tempel ke Command Prompt lalu Enter, atau pakai tab curl untuk tes tanpa install.",
        };
      }
      return {
        title: "macOS / Linux · Gemini CLI",
        code: `GOOGLE_GEMINI_BASE_URL="${GATEWAY_ORIGIN}" GEMINI_API_KEY="${keyValue}" gemini -m ${modelId}`,
        hint: "Satu baris langsung berjalan di Terminal macOS atau Linux lewat endpoint Gemini Native.",
      };
    }

    // OpenAI / Codex CLI
    if (os === "ps") {
      return {
        title: "Windows PowerShell · Codex CLI",
        code: `# Install sekali (jika perintah codex belum dikenali):\n# npm install -g @openai/codex\n$env:OPENAI_BASE_URL = "${GATEWAY_BASE_URL}"\n$env:OPENAI_API_KEY  = "${keyValue}"\ncodex --model ${modelId}`,
        hint: "Mendukung endpoint penuh OpenAI Responses API (/v1/responses, wire_api = \"responses\") maupun /v1/chat/completions.",
      };
    }
    if (os === "cmd") {
      return {
        title: "Windows CMD · Codex CLI",
        code: `rem Install sekali (jika perintah codex belum dikenali):\nrem npm install -g @openai/codex\nset "OPENAI_BASE_URL=${GATEWAY_BASE_URL}"\nset "OPENAI_API_KEY=${keyValue}"\ncodex --model ${modelId}`,
        hint: "Tempel ke Command Prompt lalu Enter (kompatibel penuh dengan Responses API /v1/responses).",
      };
    }
    return {
      title: "macOS / Linux · Codex CLI",
      code: `OPENAI_BASE_URL="${GATEWAY_BASE_URL}" OPENAI_API_KEY="${keyValue}" codex --model ${modelId}`,
      hint: "Langsung berjalan di Terminal macOS atau Linux lewat /v1/responses (wire_api = \"responses\") dan /v1/chat/completions.",
    };
  }

  if (format === "curl") {
    if (protocol === "anthropic") {
      if (os === "ps") {
        return {
          title: "PowerShell cURL · Anthropic Messages",
          code: `$body = '{"model":"${modelId}","max_tokens":256,"messages":[{"role":"user","content":"Halo Juragantoken"}]}'\n$body | curl.exe -sS -X POST "${GATEWAY_ORIGIN}/v1/messages" -H "x-api-key: ${keyValue}" -H "anthropic-version: 2023-06-01" -H "Content-Type: application/json" --data-binary "@-"`,
          hint: "Mengirim JSON lewat pipe stdin (--data-binary \"@-\") agar stabil di PowerShell 5.1+.",
        };
      }
      if (os === "cmd") {
        return {
          title: "Windows CMD cURL · Anthropic Messages",
          code: `curl.exe -sS -X POST "${GATEWAY_ORIGIN}/v1/messages" -H "x-api-key: ${keyValue}" -H "anthropic-version: 2023-06-01" -H "Content-Type: application/json" -d "{\\"model\\":\\"${modelId}\\",\\"max_tokens\\":256,\\"messages\\":[{\\"role\\":\\"user\\",\\"content\\":\\"Halo Juragantoken\\"}]}"`,
          hint: "Perintah 1 baris siap tempel di Windows Command Prompt tanpa install CLI.",
        };
      }
      return {
        title: "cURL · Anthropic Messages",
        code: `curl '${GATEWAY_ORIGIN}/v1/messages' \\\n  -H 'x-api-key: ${keyValue}' \\\n  -H 'anthropic-version: 2023-06-01' \\\n  -H 'Content-Type: application/json' \\\n  -d '{\n  "model": "${modelId}",\n  "max_tokens": 256,\n  "messages": [{"role": "user", "content": "Halo Juragantoken"}]\n}'`,
        hint: "Endpoint native Anthropic (/v1/messages) kompatibel dengan Claude Code CLI dan SDK resmi.",
      };
    }

    if (protocol === "gemini") {
      if (os === "ps") {
        return {
          title: "PowerShell cURL · Gemini Native",
          code: `$body = '{"contents":[{"parts":[{"text":"Halo Juragantoken"}]}]}'\n$body | curl.exe -sS -X POST "${GATEWAY_ORIGIN}/v1beta/models/${modelId}:generateContent" -H "x-goog-api-key: ${keyValue}" -H "Content-Type: application/json" --data-binary "@-"`,
          hint: "Mengirim JSON lewat pipe stdin (--data-binary \"@-\") untuk Windows PowerShell.",
        };
      }
      if (os === "cmd") {
        return {
          title: "Windows CMD cURL · Gemini Native",
          code: `curl.exe -sS -X POST "${GATEWAY_ORIGIN}/v1beta/models/${modelId}:generateContent" -H "x-goog-api-key: ${keyValue}" -H "Content-Type: application/json" -d "{\\"contents\\":[{\\"parts\\":[{\\"text\\":\\"Halo Juragantoken\\"}]}]}"`,
          hint: "Perintah 1 baris siap tempel di Windows Command Prompt tanpa install Gemini CLI.",
        };
      }
      return {
        title: "cURL · Gemini Native",
        code: `curl '${GATEWAY_ORIGIN}/v1beta/models/${modelId}:generateContent' \\\n  -H 'x-goog-api-key: ${keyValue}' \\\n  -H 'Content-Type: application/json' \\\n  -d '{\n  "contents": [{"parts": [{"text": "Halo Juragantoken"}]}]\n}'`,
        hint: "Endpoint Gemini Native (/v1beta/models) kompatibel dengan Gemini CLI dan Google GenAI SDK.",
      };
    }

    if (os === "ps") {
      return {
        title: "PowerShell cURL · OpenAI Compatible",
        code: `$body = '{"model":"${modelId}","messages":[{"role":"user","content":"Halo Juragantoken"}]}'\n$body | curl.exe -sS -X POST "${GATEWAY_BASE_URL}/chat/completions" -H "Authorization: Bearer ${keyValue}" -H "Content-Type: application/json" --data-binary "@-"`,
        hint: "Mengirim JSON lewat pipe stdin (--data-binary \"@-\") agar lolos di Windows PowerShell 5.1+.",
      };
    }
    if (os === "cmd") {
      return {
        title: "Windows CMD cURL · OpenAI Compatible",
        code: `curl.exe -sS -X POST "${GATEWAY_BASE_URL}/chat/completions" -H "Authorization: Bearer ${keyValue}" -H "Content-Type: application/json" -d "{\\"model\\":\\"${modelId}\\",\\"messages\\":[{\\"role\\":\\"user\\",\\"content\\":\\"Halo Juragantoken\\"}]}"`,
        hint: "Perintah 1 baris siap tempel di Windows Command Prompt untuk menguji endpoint API.",
      };
    }
    return {
      title: "cURL · OpenAI Compatible",
      code: `curl '${GATEWAY_BASE_URL}/chat/completions' \\\n  -H 'Authorization: Bearer ${keyValue}' \\\n  -H 'Content-Type: application/json' \\\n  -d '{\n  "model": "${modelId}",\n  "messages": [{"role": "user", "content": "Halo Juragantoken"}]\n}'`,
      hint: "Mendukung model GPT, Claude, Gemini, DeepSeek, Qwen, dan Kimi lewat 1 endpoint.",
    };
  }

  if (format === "python") {
    if (protocol === "anthropic") {
      return {
        title: "Python · Anthropic SDK",
        code: `# pip install anthropic\nimport anthropic\n\nclient = anthropic.Anthropic(\n    base_url="${GATEWAY_ORIGIN}",\n    api_key="${keyValue}",\n)\n\nmsg = client.messages.create(\n    model="${modelId}",\n    max_tokens=512,\n    messages=[{"role": "user", "content": "Halo Juragantoken"}],\n)\nprint(msg.content[0].text)`,
        hint: "Gunakan library resmi Anthropic Python dengan mengarahkan base_url ke Juragantoken.",
      };
    }
    if (protocol === "gemini") {
      return {
        title: "Python · OpenAI / Gemini Gateway",
        code: `# pip install openai\nfrom openai import OpenAI\n\nclient = OpenAI(\n    base_url="${GATEWAY_BASE_URL}",\n    api_key="${keyValue}",\n)\n\nres = client.chat.completions.create(\n    model="${modelId}",\n    messages=[{"role": "user", "content": "Halo Juragantoken"}],\n)\nprint(res.choices[0].message.content)`,
        hint: "Mendukung OpenAI Python SDK maupun Google GenAI SDK (http_options base_url).",
      };
    }
    return {
      title: "Python · OpenAI SDK",
      code: `# pip install openai\nfrom openai import OpenAI\n\nclient = OpenAI(\n    base_url="${GATEWAY_BASE_URL}",\n    api_key="${keyValue}",\n)\n\nres = client.chat.completions.create(\n    model="${modelId}",\n    messages=[{"role": "user", "content": "Halo Juragantoken"}],\n)\nprint(res.choices[0].message.content)`,
      hint: "Langsung tempel di Python 3.9+ tanpa mengubah struktur SDK OpenAI.",
    };
  }

  if (format === "typescript") {
    if (protocol === "anthropic") {
      return {
        title: "TypeScript · Anthropic SDK",
        code: `// npm install @anthropic-ai/sdk\nimport Anthropic from "@anthropic-ai/sdk";\n\nconst client = new Anthropic({\n  baseURL: "${GATEWAY_ORIGIN}",\n  apiKey: "${keyValue}",\n});\n\nconst msg = await client.messages.create({\n  model: "${modelId}",\n  max_tokens: 512,\n  messages: [{ role: "user", content: "Halo Juragantoken" }],\n});\nconsole.log(msg.content);`,
        hint: "Typed penuh untuk proyek Next.js dan TypeScript.",
      };
    }
    return {
      title: "TypeScript · OpenAI SDK",
      code: `// npm install openai\nimport OpenAI from "openai";\n\nconst client = new OpenAI({\n  baseURL: "${GATEWAY_BASE_URL}",\n  apiKey: "${keyValue}",\n});\n\nconst res = await client.chat.completions.create({\n  model: "${modelId}",\n  messages: [{ role: "user", content: "Halo Juragantoken" }],\n});\nconsole.log(res.choices[0]?.message?.content);`,
      hint: "Typed penuh untuk TypeScript, Next.js Route Handler, dan Node 20+.",
    };
  }

  // JavaScript ESM
  if (protocol === "anthropic") {
    return {
      title: "JavaScript · Anthropic Fetch",
      code: `const res = await fetch("${GATEWAY_ORIGIN}/v1/messages", {\n  method: "POST",\n  headers: {\n    "x-api-key": "${keyValue}",\n    "anthropic-version": "2023-06-01",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify({\n    model: "${modelId}",\n    max_tokens: 512,\n    messages: [{ role: "user", content: "Halo Juragantoken" }],\n  }),\n});\nconsole.log(await res.json());`,
      hint: "Berjalan langsung di Node 18+ dan browser tanpa package tambahan.",
    };
  }

  return {
    title: "JavaScript · OpenAI Fetch",
    code: `const res = await fetch("${GATEWAY_BASE_URL}/chat/completions", {\n  method: "POST",\n  headers: {\n    Authorization: "Bearer ${keyValue}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify({\n    model: "${modelId}",\n    messages: [{ role: "user", content: "Halo Juragantoken" }],\n  }),\n});\nconsole.log(await res.json());`,
    hint: "Berjalan langsung di Node 18+, Deno, dan Bun tanpa package tambahan.",
  };
}

export function KeyQuickStartWorkbench({
  scopeId,
  apiKey,
  defaultModelId,
  keyLabel,
  onKeyCopied,
}: KeyQuickStartWorkbenchProps) {
  const initialProto = inferProtocolFromModel(defaultModelId);
  const [showFullKey, setShowFullKey] = useState(false);
  const [protocol, setProtocol] = useState<ProtocolId>(initialProto);
  const [format, setFormat] = useState<FormatId>("cli");
  const [os, setOs] = useState<OsChoice>("ps");
  const [modelId, setModelId] = useState<string>(
    defaultModelId || defaultModelForProtocol(initialProto)
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testingLive, setTestingLive] = useState(false);
  const [liveTestResult, setLiveTestResult] = useState<{
    ok: boolean;
    status: number;
    summary: string;
    usdRate?: string | null;
  } | null>(null);

  const effectiveKey = showFullKey ? apiKey : "jt-live-TAMPILKAN_KUNCI_DULU";
  const displayKey = showFullKey ? apiKey : maskPlaintextKey(apiKey);

  const sample = buildWorkbenchCode({
    protocol,
    format,
    os,
    modelId,
    keyValue: effectiveKey,
  });

  const handleCopyText = async (tag: string, text: string, notify?: string) => {
    const ok = await copyToClipboardSafe(text);
    if (!ok) {
      if (onKeyCopied) onKeyCopied("Gagal menyalin ke clipboard.");
      return;
    }
    setCopiedId(tag);
    window.setTimeout(() => setCopiedId((prev) => (prev === tag ? null : prev)), 2400);
    if ((tag === "key" || tag === "code") && typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("jt_last_api_key", apiKey);
      } catch {
        // ignore storage errors
      }
    }
    if (notify && onKeyCopied) {
      onKeyCopied(notify);
    }
  };

  const handleCopyResolvedCode = async () => {
    if (!showFullKey) {
      setShowFullKey(true);
    }
    const resolved = buildWorkbenchCode({
      protocol,
      format,
      os,
      modelId,
      keyValue: apiKey,
    });
    await handleCopyText(
      "code",
      resolved.code,
      "Perintah siap pakai berhasil disalin ke clipboard."
    );
  };

  const handleTestLiveKey = async () => {
    setTestingLive(true);
    setLiveTestResult(null);
    try {
      const res = await fetch("/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gemini-3.8-flash",
          max_tokens: 24,
          messages: [{ role: "user", content: "Balas singkat 3 kata: KONEKSI GATEWAY OK" }],
        }),
      });
      const usdRateHeader = res.headers.get("x-juragan-usd-rate");
      const json = (await res.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };
      if (res.ok) {
        const reply = json.choices?.[0]?.message?.content?.trim() || "Respons diterima.";
        setLiveTestResult({
          ok: true,
          status: res.status,
          usdRate: usdRateHeader,
          summary: `HTTP ${res.status} OK: "${reply}"`,
        });
        if (onKeyCopied) onKeyCopied("Tes koneksi berhasil (HTTP 200 OK).");
      } else {
        setLiveTestResult({
          ok: false,
          status: res.status,
          usdRate: usdRateHeader,
          summary: json.error?.message || `Gateway merespons HTTP ${res.status}.`,
        });
      }
    } catch {
      setLiveTestResult({
        ok: false,
        status: 0,
        summary: "Gagal menghubungi endpoint /api/v1/chat/completions.",
      });
    } finally {
      setTestingLive(false);
    }
  };

  const handleToggleReveal = () => {
    const next = !showFullKey;
    setShowFullKey(next);
    if (next && typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("jt_last_api_key", apiKey);
      } catch {
        // ignore storage errors
      }
    }
  };

  const switchProtocol = (nextProto: ProtocolId) => {
    setProtocol(nextProto);
    setModelId(defaultModelForProtocol(nextProto));
  };

  const cliTabLabel =
    protocol === "anthropic"
      ? "Claude Code CLI"
      : protocol === "gemini"
      ? "Gemini CLI"
      : "Codex CLI";

  const popularModels = POPULAR_IDS.map((id) =>
    modelsCatalog.find((m) => m.id === id)
  ).filter((m): m is (typeof modelsCatalog)[number] => Boolean(m));

  return (
    <div className="kqw-wrap">
      {/* Bar API Key 2-Baris Rapi: Label + Aksi Sekunder, lalu Kunci Penuh + 1 CTA Primer */}
      <div className="kqw-keybar">
        <div className="kqw-keybar-top">
          <div className="kqw-keybar-label">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>{keyLabel || "API Key"}</span>
          </div>
          <div className="kqw-keybar-actions">
            <button
              type="button"
              className={`kqw-btn-toggle ${showFullKey ? "is-revealed" : ""}`}
              onClick={handleToggleReveal}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>{showFullKey ? "Sembunyikan" : "Tampilkan"}</span>
            </button>
            <button
              type="button"
              className="kqw-btn-test"
              disabled={testingLive}
              aria-busy={testingLive}
              onClick={() => void handleTestLiveKey()}
            >
              {testingLive ? "Menguji..." : "Tes Koneksi"}
            </button>
          </div>
        </div>
        <div className="kqw-keybar-main">
          <code className="kqw-key-value">{displayKey}</code>
          <button
            type="button"
            className="jt-btn-primary-solid"
            onClick={() =>
              void handleCopyText(
                "key",
                apiKey,
                "API Key berhasil disalin ke clipboard."
              )
            }
          >
            {copiedId === "key" ? "Tersalin" : "Salin"}
          </button>
        </div>
      </div>

      {liveTestResult && (
        <div
          className={`kqw-live-result ${liveTestResult.ok ? "is-ok" : "is-err"}`}
          role="status"
        >
          <strong>{liveTestResult.ok ? "Koneksi Gateway Aktif" : "Tes Koneksi Gagal"}</strong>
          <span>
            {liveTestResult.summary}
            {liveTestResult.usdRate ? ` (Kurs aktif: Rp ${liveTestResult.usdRate}/US$)` : ""}
          </span>
        </div>
      )}

      {/* 3 Kartu Protokol: OpenAI / Anthropic / Gemini */}
      <div className="kqw-proto-grid" role="tablist" aria-label="Pilih protokol AI">
        <button
          type="button"
          role="tab"
          aria-selected={protocol === "openai"}
          className={`kqw-proto-card ${protocol === "openai" ? "is-active" : ""}`}
          onClick={() => switchProtocol("openai")}
        >
          <strong>OpenAI / Codex</strong>
          <span>{GATEWAY_BASE_URL}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={protocol === "anthropic"}
          className={`kqw-proto-card ${protocol === "anthropic" ? "is-active" : ""}`}
          onClick={() => switchProtocol("anthropic")}
        >
          <strong>Anthropic / Claude Code</strong>
          <span>{GATEWAY_ORIGIN}/v1/messages</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={protocol === "gemini"}
          className={`kqw-proto-card ${protocol === "gemini" ? "is-active" : ""}`}
          onClick={() => switchProtocol("gemini")}
        >
          <strong>Gemini / Gemini CLI</strong>
          <span>{GATEWAY_ORIGIN}/v1beta</span>
        </button>
      </div>

      {/* Toolbar Model & Tab Format Kode */}
      <div className="kqw-sample-shell">
        <div className="kqw-sample-top">
          <div className="kqw-sample-meta">
            <label htmlFor={`kqw-model-${scopeId}`} className="kqw-model-label">
              Model:
            </label>
            <select
              id={`kqw-model-${scopeId}`}
              className="kqw-model-select"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              {popularModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.id})
                </option>
              ))}
              {!popularModels.some((m) => m.id === modelId) && (
                <option value={modelId}>{modelId}</option>
              )}
            </select>
          </div>

          <div className="kqw-format-tabs" role="tablist" aria-label="Pilih format kode">
            {(
              [
                { id: "cli", label: cliTabLabel },
                { id: "curl", label: "curl" },
                { id: "python", label: "Python" },
                { id: "typescript", label: "TypeScript" },
                { id: "javascript", label: "JavaScript" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={format === t.id}
                className={`kqw-format-tab ${format === t.id ? "is-active" : ""}`}
                onClick={() => setFormat(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {(format === "cli" || format === "curl") && (
          <div className="kqw-os-bar">
            <span className="kqw-os-caption">Terminal:</span>
            <button
              type="button"
              className={`kqw-os-btn ${os === "ps" ? "is-active" : ""}`}
              onClick={() => setOs("ps")}
            >
              Windows PowerShell
            </button>
            <button
              type="button"
              className={`kqw-os-btn ${os === "cmd" ? "is-active" : ""}`}
              onClick={() => setOs("cmd")}
            >
              Windows CMD
            </button>
            <button
              type="button"
              className={`kqw-os-btn ${os === "unix" ? "is-active" : ""}`}
              onClick={() => setOs("unix")}
            >
              macOS / Linux
            </button>
          </div>
        )}

        <div className="kqw-code-head">
          <span>{sample.title}</span>
          <button
            type="button"
            className="kqw-copy-code-btn"
            onClick={() => void handleCopyResolvedCode()}
          >
            {copiedId === "code" ? "Tersalin" : "Salin Kode"}
          </button>
        </div>

        <pre className="kqw-code-pre">
          <code>{sample.code}</code>
        </pre>

        <div className="kqw-code-hint">{sample.hint}</div>
      </div>
    </div>
  );
}
