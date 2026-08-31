import { describe, expect, it } from "vitest";

describe("Annotation Normalized Coordinates", () => {
  it("deve mapear coordenadas de tela para coordenadas normalizadas da página (0 a 1)", () => {
    const pageWidth = 800;
    const pageHeight = 1130;

    const screenX = 400;
    const screenY = 565;

    const normalizedX = screenX / pageWidth;
    const normalizedY = screenY / pageHeight;

    expect(normalizedX).toBe(0.5);
    expect(normalizedY).toBe(0.5);
  });

  it("deve reconstruir coordenadas físicas sob diferentes níveis de zoom sem perda de alinhamento", () => {
    const normalizedPoint = { x: 0.25, y: 0.75 };

    // Zoom 100% (800 x 1130)
    const renderWidth100 = 800;
    const renderHeight100 = 1130;
    const canvasX100 = normalizedPoint.x * renderWidth100;
    const canvasY100 = normalizedPoint.y * renderHeight100;

    expect(canvasX100).toBe(200);
    expect(canvasY100).toBe(847.5);

    // Zoom 150% (1200 x 1695)
    const renderWidth150 = 800 * 1.5;
    const renderHeight150 = 1130 * 1.5;
    const canvasX150 = normalizedPoint.x * renderWidth150;
    const canvasY150 = normalizedPoint.y * renderHeight150;

    expect(canvasX150).toBe(300);
    expect(canvasY150).toBe(1271.25);

    // Proporção idêntica
    expect(canvasX150 / renderWidth150).toBe(canvasX100 / renderWidth100);
    expect(canvasY150 / renderHeight150).toBe(canvasY100 / renderHeight100);
  });

  it("deve suportar cálculo de pontos isolados (pingo no i / ponto único)", () => {
    const singlePoint = { x: 0.5, y: 0.5, pressure: 0.7, t: 1000 };
    expect(singlePoint.x).toBe(0.5);
    expect(singlePoint.y).toBe(0.5);
    expect(singlePoint.pressure).toBe(0.7);
  });
});
