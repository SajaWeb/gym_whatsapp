// Proveedores de IA con la API "Responses" compatible con OpenAI. Sin dependencias de servidor: también lo usa el panel.
export type Provider = "openai" | "kimi";
export const PROVIDERS: Record<Provider, { name: string; baseURL?: string; models: string[]; keysAt: string; options: object }> = {
  openai: {
    name: "OpenAI", models: ["gpt-6-luna"], keysAt: "platform.openai.com",
    options: { store: false, include: ["reasoning.encrypted_content"], max_output_tokens: 4000 },
  },
  kimi: {
    name: "Kimi", baseURL: "https://api.moonshot.ai/v1", models: ["kimi-k3.1-pro", "kimi-k3.1-pro-highspeed", "kimi-k3"], keysAt: "platform.kimi.ai",
    // K3 siempre razona y por defecto lo hace al máximo; "low" basta para atender chats y es lo más rápido y barato.
    options: { reasoning: { effort: "low" }, max_output_tokens: 16000 },
  },
};
