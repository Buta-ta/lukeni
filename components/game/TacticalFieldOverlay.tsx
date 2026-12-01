// components/game/TacticalFieldOverlay.tsx
// Implémente les Points 1 & 2 du gameplay 2.5D zéro-budget :
// 1. Lampe torche / Lumière noire interactive qui suit le doigt ou la souris, avec poussières en suspension
// 2. Rondes de patrouille militaires sonores + balayage de projecteur + mécanique "Se cacher / Retenir son souffle"
"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Flashlight, EyeOff, ShieldAlert, Sparkles } from "lucide-react";
import { tacticalAudio } from "@/lib/game/tacticalAudio";

export type LightMode = "ambient" | "flashlight" | "uv";
export type PatrolPhase = "calm" | "approaching" | "sweeping" | "cleared" | "spotted";

interface TacticalFieldOverlayProps {
  sceneId: string;
  sceneTitle?: string;
  hasHiddenEvidence?: boolean;
  isModalOpen?: boolean;
  lang?: "fr" | "en";
  onLightBeamActiveChange?: (active: boolean, mode: LightMode) => void;
  onPatrolSpotted?: () => void;
  onPatrolEvaded?: () => void;
}

// Détecte automatiquement si la scène est une scène de terrain sous tension militaire (ex: 1960-1961)
function isHostileHistoricalScene(title = "", hasHidden = false): boolean {
  const lower = title.toLowerCase();
  // Les bureaux fédéraux de 2080 et la salle Vodou sont des zones alliées sûres
  if (
    lower.includes("fédér") ||
    lower.includes("feder") ||
    lower.includes("hall du bureau") ||
    lower.includes("vodou")
  ) {
    return false;
  }
  return (
    hasHidden ||
    lower.includes("résidence") ||
    lower.includes("residence") ||
    lower.includes("salon") ||
    lower.includes("saccag") ||
    lower.includes("traque") ||
    lower.includes("passage") ||
    lower.includes("arrestation") ||
    lower.includes("accord") ||
    lower.includes("camp") ||
    lower.includes("hardy") ||
    lower.includes("katanga") ||
    lower.includes("nuit")
  );
}

// Poussières fixes générées une fois pour un effet atmosphérique léger
const DUST_PARTICLES = Array.from({ length: 14 }, (_, i) => ({
  id: i,
  left: `${(i * 19 + 7) % 92}%`,
  top: `${(i * 29 + 11) % 86}%`,
  size: 2 + (i % 3),
  duration: 5 + (i % 5) * 1.4,
  delay: (i % 4) * 0.7,
}));

export default function TacticalFieldOverlay({
  sceneId,
  sceneTitle = "",
  hasHiddenEvidence = false,
  isModalOpen = false,
  lang = "fr",
  onLightBeamActiveChange,
  onPatrolSpotted,
  onPatrolEvaded,
}: TacticalFieldOverlayProps) {
  const isHostile = isHostileHistoricalScene(sceneTitle, hasHiddenEvidence);

  // En zone hostile avec indices cachés, on démarre directement en mode Lampe Torche !
  const [lightMode, setLightMode] = useState<LightMode>(() =>
    isHostile && hasHiddenEvidence ? "flashlight" : "ambient"
  );
  const [beamPos, setBeamPos] = useState<{ x: number; y: number }>({ x: 50, y: 50 });

  // État Patrouille & Infiltration
  const [patrolPhase, setPatrolPhase] = useState<PatrolPhase>("calm");
  const [isHiding, setIsHiding] = useState(false);
  const [patrolCountdown, setPatrolCountdown] = useState<number>(0);

  const isHidingRef = useRef(false);
  const lightModeRef = useRef<LightMode>(lightMode);
  const isModalOpenRef = useRef(isModalOpen);

  useEffect(() => {
    isHidingRef.current = isHiding;
  }, [isHiding]);

  useEffect(() => {
    lightModeRef.current = lightMode;
    onLightBeamActiveChange?.(lightMode !== "ambient" && !isHiding, lightMode);
  }, [lightMode, isHiding, onLightBeamActiveChange]);

  useEffect(() => {
    isModalOpenRef.current = isModalOpen;
  }, [isModalOpen]);

  // Réinitialiser intelligemment au changement de scène
  useEffect(() => {
    const nextDefault: LightMode = isHostile && hasHiddenEvidence ? "flashlight" : "ambient";
    setLightMode(nextDefault);
    setPatrolPhase("calm");
    setIsHiding(false);
  }, [sceneId, isHostile, hasHiddenEvidence]);

  // Suivre le curseur / le doigt sur tout l'écran sans bloquer les clics sur le panorama 3D
  useEffect(() => {
    const updateFromCoords = (clientX: number, clientY: number) => {
      if (window.innerWidth === 0 || window.innerHeight === 0) return;
      const x = Math.max(5, Math.min(95, (clientX / window.innerWidth) * 100));
      const y = Math.max(5, Math.min(95, (clientY / window.innerHeight) * 100));
      setBeamPos({ x, y });
    };

    const onMouseMove = (e: MouseEvent) => updateFromCoords(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        updateFromCoords(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches[0]) {
        updateFromCoords(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchstart", onTouchStart);
    };
  }, []);

  // Touche espace / H pour se cacher rapidement sur ordinateur, L pour lampe torche
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "l" || e.key === "L") {
        cycleLightMode();
      }
      if ((e.key === "h" || e.key === "H") && (patrolPhase === "approaching" || patrolPhase === "sweeping")) {
        setIsHiding(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "h" || e.key === "H") {
        setIsHiding(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patrolPhase, lightMode]);

  const cycleLightMode = useCallback(() => {
    setLightMode((prev) => {
      const next: LightMode =
        prev === "ambient" ? "flashlight" : prev === "flashlight" ? "uv" : "ambient";
      tacticalAudio.playFlashlightClick(next !== "ambient");
      return next;
    });
  }, []);

  // Battements de cœur pendant que le joueur se cache
  useEffect(() => {
    if (!isHiding) return;
    tacticalAudio.playHeartbeat();
    const hb = setInterval(() => {
      tacticalAudio.playHeartbeat();
    }, 1050);
    return () => clearInterval(hb);
  }, [isHiding]);

  // ── BOUCLE DE PATROUILLE MILITAIRE (uniquement dans les scènes hostiles) ──
  useEffect(() => {
    if (!isHostile) return;

    let cancelled = false;
    let mainTimer: NodeJS.Timeout | null = null;
    let stepInterval: NodeJS.Timeout | null = null;

    const scheduleNextPatrol = (delayMs: number) => {
      mainTimer = setTimeout(() => {
        if (cancelled) return;
        // Si le joueur est déjà en plein dialogue ou mini-jeu, on reporte doucement la ronde
        if (isModalOpenRef.current) {
          scheduleNextPatrol(18000);
          return;
        }
        startPatrolSequence();
      }, delayMs);
    };

    const startPatrolSequence = () => {
      if (cancelled) return;
      setPatrolPhase("approaching");
      setPatrolCountdown(5);

      let stepCount = 0;
      stepInterval = setInterval(() => {
        if (cancelled) return;
        stepCount++;
        tacticalAudio.playBootStep(0.35 + stepCount * 0.12);
        setPatrolCountdown((c) => Math.max(0, c - 1));
      }, 950);

      // Après ~4.8s d'approche : le projecteur balaye la pièce pendant 3.2s !
      mainTimer = setTimeout(() => {
        if (stepInterval) clearInterval(stepInterval);
        if (cancelled) return;

        // Si une modale s'est ouverte entre-temps, annuler sans punir
        if (isModalOpenRef.current) {
          setPatrolPhase("calm");
          scheduleNextPatrol(45000);
          return;
        }

        setPatrolPhase("sweeping");
        tacticalAudio.playBootStep(0.95);

        // Vérification pendant le passage du faisceau
        mainTimer = setTimeout(() => {
          if (cancelled) return;
          const playerHidden = isHidingRef.current || lightModeRef.current === "ambient";
          // Pour vraiment récompenser le réflexe : si le joueur tient "Se cacher", il est 100% invisible.
          // S'il a laissé sa lampe torche/UV allumée sans se cacher, il est repéré !
          const caught = !isHidingRef.current && lightModeRef.current !== "ambient";

          if (caught) {
            setPatrolPhase("spotted");
            tacticalAudio.playSpottedAlert();
            onPatrolSpotted?.();
          } else {
            setPatrolPhase("cleared");
            if (isHidingRef.current || playerHidden) {
              onPatrolEvaded?.();
            }
          }

          mainTimer = setTimeout(() => {
            if (cancelled) return;
            setPatrolPhase("calm");
            setIsHiding(false);
            // Prochaine ronde dans 55 à 75 secondes
            scheduleNextPatrol(55000 + Math.floor(Math.random() * 20000));
          }, 2400);
        }, 3000);
      }, 4800);
    };

    // Première ronde après 38 secondes dans la scène pour laisser le joueur s'orienter
    scheduleNextPatrol(38000);

    return () => {
      cancelled = true;
      if (mainTimer) clearTimeout(mainTimer);
      if (stepInterval) clearInterval(stepInterval);
    };
  }, [sceneId, isHostile, onPatrolSpotted, onPatrolEvaded]);

  // Style du faisceau lumineux (Lampe Torche chaude ou UV Lumière Noire violette)
  const getBeamBackground = () => {
    if (isHiding) {
      return "radial-gradient(circle 90px at 50% 50%, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.97) 100%)";
    }
    if (lightMode === "flashlight") {
      return `radial-gradient(circle 185px at ${beamPos.x}% ${beamPos.y}%, rgba(255,244,214,0.06) 0%, rgba(255,215,130,0.04) 42%, rgba(2,2,8,0.88) 78%, rgba(0,0,0,0.95) 100%)`;
    }
    if (lightMode === "uv") {
      return `radial-gradient(circle 195px at ${beamPos.x}% ${beamPos.y}%, rgba(168,85,247,0.22) 0%, rgba(88,28,135,0.18) 45%, rgba(4,2,16,0.90) 78%, rgba(0,0,0,0.96) 100%)`;
    }
    return "none";
  };

  return (
    <>
      {/* ══════════════════════════════════════════════════════════════
          1. COUCHE ATMOSPHÉRIQUE 2.5D : FAISCEAU TORCHE / UV + POUSSIÈRES
         ══════════════════════════════════════════════════════════════ */}
      {(lightMode !== "ambient" || isHiding) && !isModalOpen && (
        <div
          className="fixed inset-0 z-[15] pointer-events-none transition-opacity duration-300"
          style={{ background: getBeamBackground() }}
        >
          {/* Halo interne de lentille */}
          {!isHiding && (
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
              style={{
                left: `${beamPos.x}%`,
                top: `${beamPos.y}%`,
                width: 350,
                height: 350,
                border:
                  lightMode === "uv"
                    ? "1px solid rgba(192,132,252,0.28)"
                    : "1px solid rgba(253,224,71,0.16)",
                boxShadow:
                  lightMode === "uv"
                    ? "inset 0 0 50px rgba(168,85,247,0.22)"
                    : "inset 0 0 40px rgba(251,191,36,0.10)",
              }}
            />
          )}

          {/* Poussières flottantes dans l'obscurité */}
          {DUST_PARTICLES.map((p) => (
            <motion.span
              key={p.id}
              className="absolute rounded-full pointer-events-none"
              style={{
                left: p.left,
                top: p.top,
                width: p.size,
                height: p.size,
                backgroundColor:
                  lightMode === "uv" ? "rgba(216,180,254,0.45)" : "rgba(254,243,199,0.35)",
              }}
              animate={{
                y: [0, -18, 0],
                x: [0, 8, 0],
                opacity: [0.1, 0.55, 0.1],
              }}
              transition={{
                duration: p.duration,
                delay: p.delay,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            />
          ))}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          2. BALAYAGE DU PROJECTEUR DE PATROUILLE MILITAIRE
         ══════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {patrolPhase === "sweeping" && !isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[18] pointer-events-none overflow-hidden"
          >
            <motion.div
              initial={{ x: "-40%" }}
              animate={{ x: "130%" }}
              transition={{ duration: 2.9, ease: "easeInOut" }}
              className="absolute inset-y-0 w-[45vw]"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, rgba(255,245,200,0.22) 45%, rgba(255,255,255,0.35) 50%, rgba(255,245,200,0.22) 55%, transparent 100%)",
                transform: "skewX(-18deg)",
              }}
            />
          </motion.div>
        )}

        {patrolPhase === "spotted" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.55, 0.15, 0.45, 0] }}
            transition={{ duration: 1.4 }}
            className="fixed inset-0 z-[45] pointer-events-none bg-red-600/40"
          />
        )}
      </AnimatePresence>

      {/* ══════════════════════════════════════════════════════════════
          3. CONTRÔLES TACTIQUES FLOTTANTS (Lampe Torche / UV + Se Cacher)
         ══════════════════════════════════════════════════════════════ */}
      {!isModalOpen && (
        <div
          className="fixed bottom-[19.8rem] left-5 z-50 flex flex-col items-start gap-2.5"
          data-ui-block="true"
        >
          {/* Bouton Lampe Torche / UV / Normal */}
          <button
            onClick={cycleLightMode}
            className={`group flex items-center gap-2 px-3 py-2 rounded-full border backdrop-blur-md shadow-xl transition-all text-xs font-mono font-bold ${
              lightMode === "flashlight"
                ? "bg-amber-400/90 text-black border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.5)]"
                : lightMode === "uv"
                  ? "bg-purple-500/90 text-white border-purple-300 shadow-[0_0_22px_rgba(168,85,247,0.65)]"
                  : "bg-black/65 text-gray-200 border-white/20 hover:bg-black/85 hover:border-[#D4AF37]/50"
            }`}
            title={
              lang === "fr"
                ? "Basculer l'éclairage : Normal → Lampe Torche → Lumière Noire UV (Touche L)"
                : "Cycle light: Ambient → Flashlight → UV Blacklight (Key L)"
            }
          >
            {lightMode === "uv" ? <Sparkles size={16} /> : <Flashlight size={16} />}
            <span className="hidden sm:inline">
              {lightMode === "ambient"
                ? lang === "fr"
                  ? "Torche : OFF"
                  : "Torch: OFF"
                : lightMode === "flashlight"
                  ? lang === "fr"
                    ? "Torche : ON"
                    : "Torch: ON"
                  : lang === "fr"
                    ? "Spectre UV"
                    : "UV Beam"}
            </span>
          </button>

          {lightMode !== "ambient" && patrolPhase === "calm" && (
            <div className="px-2.5 py-1 rounded-md bg-black/75 border border-white/10 text-[10px] font-mono text-amber-200/90 max-w-[190px] leading-tight pointer-events-none">
              {lightMode === "flashlight"
                ? lang === "fr"
                  ? "🔦 Balayez la scène : le faisceau révèle les preuves cachées."
                  : "🔦 Sweep the scene: the beam reveals hidden clues."
                : lang === "fr"
                  ? "🟣 Lumière UV active : détecte les traces et encres secrètes."
                  : "🟣 UV Blacklight: detects hidden traces & ink."}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          4. ALERTE DE RONDE MILITAIRE & BOUTON "RETENIR SON SOUFFLE"
         ══════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {(patrolPhase === "approaching" || patrolPhase === "sweeping") && !isModalOpen && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-[55] w-[92vw] max-w-md"
            data-ui-block="true"
          >
            <div
              className={`rounded-2xl border-2 p-3.5 backdrop-blur-xl shadow-2xl transition-colors ${
                isHiding
                  ? "bg-emerald-950/90 border-emerald-400/60"
                  : patrolPhase === "sweeping"
                    ? "bg-red-950/95 border-red-500 animate-pulse"
                    : "bg-amber-950/90 border-amber-500/80"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldAlert
                    size={22}
                    className={
                      isHiding
                        ? "text-emerald-400 flex-shrink-0"
                        : "text-red-400 animate-bounce flex-shrink-0"
                    }
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-black uppercase tracking-wider text-white">
                      {isHiding
                        ? lang === "fr"
                          ? "DANS L'OMBRE — SOUFFLE COUPÉ…"
                          : "IN SHADOWS — HOLDING BREATH…"
                        : patrolPhase === "sweeping"
                          ? lang === "fr"
                            ? "⚠️ PROJECTEUR SUR LA ZONE !"
                            : "⚠️ SEARCHLIGHT SWEEPING!"
                          : lang === "fr"
                            ? `🚨 PATROUILLE EN APPROCHE (${patrolCountdown}s)`
                            : `🚨 PATROL APPROACHING (${patrolCountdown}s)`}
                    </p>
                    <p className="text-[11px] text-gray-300 leading-snug mt-0.5">
                      {isHiding
                        ? lang === "fr"
                          ? "Ne bougez plus jusqu'à la fin de la ronde."
                          : "Stay still until the patrol passes."
                        : lightMode === "ambient"
                          ? lang === "fr"
                            ? "Votre lampe est éteinte — cachez-vous pour rester furtif !"
                            : "Torch is off — hide to stay completely unseen!"
                          : lang === "fr"
                            ? "Votre lampe va vous trahir ! Éteignez ou cachez-vous !"
                            : "Your light will expose you! Hide immediately!"}
                    </p>
                  </div>
                </div>

                <button
                  onMouseDown={() => setIsHiding(true)}
                  onMouseUp={() => setIsHiding(false)}
                  onMouseLeave={() => setIsHiding(false)}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    setIsHiding(true);
                  }}
                  onTouchEnd={() => setIsHiding(false)}
                  onClick={() => setIsHiding((v) => !v)}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all select-none ${
                    isHiding
                      ? "bg-emerald-400 text-black shadow-[0_0_20px_rgba(52,211,153,0.6)] scale-95"
                      : "bg-white text-black hover:bg-[#D4AF37] shadow-lg"
                  }`}
                >
                  <EyeOff size={15} />
                  {isHiding
                    ? lang === "fr"
                      ? "Caché"
                      : "Hidden"
                    : lang === "fr"
                      ? "Se cacher"
                      : "Hide"}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {(patrolPhase === "spotted" || patrolPhase === "cleared") && !isModalOpen && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-[55]"
          >
            <div
              className={`px-4 py-2.5 rounded-full border font-mono text-xs font-bold backdrop-blur-xl shadow-2xl ${
                patrolPhase === "spotted"
                  ? "bg-red-950/95 border-red-500 text-red-200"
                  : "bg-emerald-950/95 border-emerald-500/60 text-emerald-200"
              }`}
            >
              {patrolPhase === "spotted"
                ? lang === "fr"
                  ? "🚨 Repéré par la ronde ! Vous perdez 2 Cauris dans la fuite."
                  : "🚨 Spotted by patrol! You lost 2 Cauris escaping."
                : lang === "fr"
                  ? "✓ La patrouille s'éloigne. Voie libre, Capitaine."
                  : "✓ Patrol moved on. Clear to proceed, Captain."}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
