import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Empacota só o necessário pra rodar (sem node_modules inteiro) — é o que
  // o Dockerfile de produção usa como base da imagem final.
  devIndicators: false,
  output: "standalone",
  // O corpo passa pelo proxy, que corta em 10 MB por padrão. As conversas aceitam até 25.
  experimental: { proxyClientMaxBodySize: "28mb" },
};

export default nextConfig;
