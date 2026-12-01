// components/game/TactileRummageStage.tsx
// Point 1 & 3a : "Zoom Tiroir / Fouille Physique 2.5D"
// Quand le joueur inspecte une preuve qui n'est pas encore collectée, il doit d'abord
// écarter du doigt ou de la souris 3 objets/archives superposés pour dégager la pièce à conviction !
"use client";

import React, { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Hand, CheckCircle2 } from "lucide-react";
import { tacticalAudio } from "@/lib/game/tacticalAudio";

interface Props {
  evidenceId: string;
  label?: string;
  mediaUrl?: string;
  mediaType?: string;
  lang?: "fr" | "en";
  onUncovered: () => void;
}

interface ClutterItem {
  id: string;
  titleFr: string;
  titleEn: string;
  subFr: string;
  subEn: string;
  bgClass: string;
  borderClass: string;
  rot: number;
  initX: number;
  initY: number;
  stamp?: string;
}

function buildClutterForEvidence(label = "", seedStr = ""): ClutterItem[] {
  const lower = label.toLowerCase();
  const seed = seedStr.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  // Thème Mécanique / Véhicule / Terrain extérieur
  if (
    lower.includes("bougie") ||
    lower.includes("cric") ||
    lower.includes("voiture") ||
    lower.includes("cartouche") ||
    lower.includes("radio") ||
    lower.includes("mégaphone") ||
    lower.includes("megaphone")
  ) {
    return [
      {
        id: "rag",
        titleFr: "Chiffon imbibé de cambouis",
        titleEn: "Grease-stained rag",
        subFr: "Odeur d'huile moteur et de terre humide",
        subEn: "Smells of motor oil and wet mud",
        bgClass: "bg-gradient-to-br from-stone-800 via-zinc-900 to-neutral-950",
        borderClass: "border-stone-600/60",
        rot: -7 + (seed % 5),
        initX: -22,
        initY: -12,
        stamp: "ATELIER A.N.C.",
      },
      {
        id: "leaves",
        titleFr: "Feuilles de palmier & boue tropicale",
        titleEn: "Palm leaves & tropical mud",
        subFr: "Arrachées par la tempête de 21h00",
        subEn: "Torn off during the 9 PM storm",
        bgClass: "bg-gradient-to-br from-emerald-950 via-stone-900 to-black",
        borderClass: "border-emerald-700/40",
        rot: 9 - (seed % 4),
        initX: 26,
        initY: 14,
      },
      {
        id: "tarp",
        titleFr: "Pan de bâche militaire kaki",
        titleEn: "Khaki military tarp corner",
        subFr: "Recouvre partiellement l'indice",
        subEn: "Partially conceals the evidence",
        bgClass: "bg-gradient-to-br from-olive-900 bg-[#282c1e] to-[#14170f]",
        borderClass: "border-amber-700/40",
        rot: -3,
        initX: 0,
        initY: 4,
        stamp: "MATÉRIEL 1960",
      },
    ];
  }

  // Thème Poche / Valise / Cigarettes / Effets personnels
  if (
    lower.includes("cigarette") ||
    lower.includes("valise") ||
    lower.includes("affaire") ||
    lower.includes("poche")
  ) {
    return [
      {
        id: "newspaper",
        titleFr: "Coupure du « Courrier d'Afrique »",
        titleEn: "Clipping from 'Courrier d'Afrique'",
        subFr: "Édition froissée de Léopoldville — Nov. 1960",
        subEn: "Crumpled Léopoldville edition — Nov. 1960",
        bgClass: "bg-gradient-to-br from-[#d9cdb4] via-[#c4b494] to-[#a89674] text-stone-900",
        borderClass: "border-stone-700/40",
        rot: 6,
        initX: 18,
        initY: -14,
        stamp: "ÉDITION DU SOIR",
      },
      {
        id: "matches",
        titleFr: "Boîte d'allumettes & reçus froissés",
        titleEn: "Matchbox & crumpled receipts",
        subFr: "Hôtel Memling — Léopoldville",
        subEn: "Hotel Memling — Léopoldville",
        bgClass: "bg-gradient-to-br from-amber-950 via-red-950 to-stone-950",
        borderClass: "border-amber-500/40",
        rot: -11,
        initX: -24,
        initY: 16,
      },
      {
        id: "cloth",
        titleFr: "Doublure de veste déchirée",
        titleEn: "Torn jacket lining",
        subFr: "Quelque chose est glissé juste en dessous…",
        subEn: "Something is tucked right underneath…",
        bgClass: "bg-gradient-to-br from-slate-800 via-slate-900 to-black",
        borderClass: "border-slate-600/50",
        rot: 2,
        initX: -4,
        initY: 0,
      },
    ];
  }

  // Thème par défaut : Bureau saccagé / Dossiers / Archives classifiées
  return [
    {
      id: "folder",
      titleFr: "Chemise cartonnée « SÛRETÉ NATIONALE »",
      titleEn: "'NATIONAL SECURITY' Cardboard Folder",
      subFr: "Dossier renversé pendant la perquisition",
      subEn: "File knocked over during the raid",
      bgClass: "bg-gradient-to-br from-[#cbb489] via-[#b39867] to-[#8f7447] text-stone-950",
      borderClass: "border-amber-900/60",
      rot: -6 + (seed % 4),
      initX: -18,
      initY: -10,
      stamp: "CONFIDENTIEL",
    },
    {
      id: "telegram_scrap",
      titleFr: "Brouillons administratifs & carbone noir",
      titleEn: "Administrative drafts & carbon paper",
      subFr: "Feuillets éparpillés sur le sol",
      subEn: "Scattered sheets on the floor",
      bgClass: "bg-gradient-to-br from-slate-200 via-stone-300 to-stone-400 text-stone-900",
      borderClass: "border-stone-500",
      rot: 8 - (seed % 5),
      initX: 22,
      initY: 12,
      stamp: "1960",
    },
    {
      id: "debris",
      titleFr: "Registre renversé & verre brisé",
      titleEn: "Overturned ledger & shattered glass",
      subFr: "Écartez cet obstacle pour dégager la preuve",
      subEn: "Push this aside to uncover the evidence",
      bgClass: "bg-gradient-to-br from-stone-800 via-neutral-900 to-black",
      borderClass: "border-[#D4AF37]/40",
      rot: -2,
      initX: 0,
      initY: 4,
      stamp: "ARCHIVES",
    },
  ];
}

export default function TactileRummageStage({
  evidenceId,
  label = "",
  mediaUrl,
  mediaType = "image",
  lang = "fr",
  onUncovered,
}: Props) {
  const items = useMemo(() => buildClutterForEvidence(label, evidenceId), [label, evidenceId]);
  const [clearedIds, setClearedIds] = useState<string[]>([]);

  const handleClearItem = (id: string) => {
    setClearedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      tacticalAudio.playPaperRustle();
      if (next.length >= items.length) {
        setTimeout(() => {
          tacticalAudio.playBreakthrough();
          onUncovered();
        }, 320);
      }
      return next;
    });
  };

  const remaining = items.length - clearedIds.length;

  return (
    <div className="relative rounded-2xl overflow-hidden bg-[#07070c] border border-[#D4AF37]/30 select-none p-4">
      {/* Bandeau d'instruction tactile */}
      <div className="flex items-center justify-between gap-2 mb-3 px-1">
        <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-mono font-bold">
          <Hand size={15} className="animate-bounce" />
          <span>
            {lang === "fr"
              ? "FOUILLE PHYSIQUE : Glissez ou touchez les objets pour dégager la preuve"
              : "TACTILE SEARCH: Drag or tap items aside to uncover the evidence"}
          </span>
        </div>
        <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30 flex-shrink-0">
          {items.length - remaining}/{items.length}
        </span>
      </div>

      {/* Zone du tiroir / bureau en 2.5D */}
      <div
        className="relative w-full rounded-xl overflow-hidden border border-white/10 flex items-center justify-center"
        style={{
          height: 330,
          background:
            "radial-gradient(circle at center, rgba(35,28,18,0.85) 0%, rgba(8,8,12,0.98) 100%)",
        }}
      >
        {/* Aperçu flouté de la vraie preuve tout au fond */}
        <div className="absolute inset-4 flex items-center justify-center pointer-events-none">
          {mediaType === "image" && mediaUrl ? (
            <img
              src={mediaUrl}
              alt=""
              draggable={false}
              className="max-h-full max-w-full object-contain rounded-lg transition-all duration-500"
              style={{
                filter:
                  remaining === 0
                    ? "blur(0px) brightness(1)"
                    : `blur(${remaining * 4}px) brightness(${0.45 + (3 - remaining) * 0.15})`,
                transform: `scale(${0.92 + (3 - remaining) * 0.025})`,
              }}
            />
          ) : (
            <div className="px-6 py-4 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/40 text-[#D4AF37] font-mono text-sm">
              {label || (lang === "fr" ? "Pièce à conviction" : "Key Evidence")}
            </div>
          )}
        </div>

        {/* Couches d'objets physiques à pousser (Drag ou Tap) */}
        <AnimatePresence>
          {items.map((item, idx) => {
            if (clearedIds.includes(item.id)) return null;
            const isLightPaper = item.bgClass.includes("text-stone-9");

            return (
              <motion.div
                key={item.id}
                drag
                dragMomentum={false}
                initial={{
                  x: item.initX,
                  y: item.initY,
                  rotate: item.rot,
                  scale: 0.96,
                  opacity: 0,
                }}
                animate={{
                  x: item.initX,
                  y: item.initY,
                  rotate: item.rot,
                  scale: 1,
                  opacity: 1,
                }}
                exit={{
                  x: idx % 2 === 0 ? -340 : 340,
                  y: -80,
                  rotate: idx % 2 === 0 ? -32 : 32,
                  opacity: 0,
                  transition: { duration: 0.28 },
                }}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.98, cursor: "grabbing" }}
                onDragEnd={(_, info) => {
                  const dist = Math.hypot(info.offset.x, info.offset.y);
                  if (dist > 45) {
                    handleClearItem(item.id);
                  }
                }}
                onClick={() => handleClearItem(item.id)}
                style={{ zIndex: 10 + idx }}
                className={`absolute w-[78%] max-w-[330px] h-[185px] rounded-xl border-2 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.85)] cursor-grab active:cursor-grabbing flex flex-col justify-between ${item.bgClass} ${item.borderClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded border ${
                      isLightPaper
                        ? "border-stone-800/30 bg-stone-900/10 text-stone-800"
                        : "border-white/15 bg-black/40 text-gray-300"
                    }`}
                  >
                    {lang === "fr" ? `Couche ${items.length - idx}` : `Layer ${items.length - idx}`}
                  </span>
                  {item.stamp && (
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest px-2 py-0.5 rounded border-2 border-red-700/70 text-red-700 -rotate-6">
                      {item.stamp}
                    </span>
                  )}
                </div>

                <div>
                  <p
                    className={`font-serif font-bold text-base leading-snug ${
                      isLightPaper ? "text-stone-900" : "text-white"
                    }`}
                  >
                    {lang === "fr" ? item.titleFr : item.titleEn}
                  </p>
                  <p
                    className={`text-xs mt-1 ${
                      isLightPaper ? "text-stone-700" : "text-gray-400"
                    }`}
                  >
                    {lang === "fr" ? item.subFr : item.subEn}
                  </p>
                </div>

                <div
                  className={`text-[10px] font-mono flex items-center justify-between pt-2 border-t ${
                    isLightPaper
                      ? "border-stone-800/20 text-stone-700"
                      : "border-white/10 text-gray-400"
                  }`}
                >
                  <span>
                    {lang === "fr"
                      ? "⇄ Glisser hors du cadre ou toucher pour écarter"
                      : "⇄ Drag aside or tap to move"}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {remaining === 0 && (
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="relative z-30 flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500 text-black font-mono text-xs font-black shadow-2xl"
          >
            <CheckCircle2 size={16} />
            {lang === "fr" ? "PREUVE DÉGAGÉE !" : "EVIDENCE UNCOVERED!"}
          </motion.div>
        )}
      </div>
    </div>
  );
}
