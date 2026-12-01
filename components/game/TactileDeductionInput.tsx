// components/game/TactileDeductionInput.tsx
// Point 4 : Remplace la saisie clavier frustrante ("Tape 04H15") par un Bureau de Déduction Tactile
// façon "The Case of the Golden Idol / Obra Dinn" : le joueur assemble la conclusion en touchant
// des étiquettes d'archives (jetons de preuves + leurres crédibles), tout en gardant un mode clavier libre optionnel.
"use client";

import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { FileCheck2, Keyboard, RotateCcw, Tag } from "lucide-react";
import { tacticalAudio } from "@/lib/game/tacticalAudio";

interface Props {
  enigmaId: string;
  question: string;
  expectedAnswerRaw: string;
  lang?: "fr" | "en";
  onSubmitAnswer: (assembledAnswer: string) => void;
}

// Génère des étiquettes crédibles dans l'univers 1960/Congo selon le type de réponse attendue
function generateDistractors(correctTokens: string[], question: string, seedStr: string): string[] {
  const joined = correctTokens.join(" ").toLowerCase();
  const qLower = question.toLowerCase();
  const seed = seedStr.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);

  let pool: string[] = [];

  // Format horaire (ex: 21h45, 04H15)
  if (/^\d{1,2}h\d{2}$/i.test(joined)) {
    pool = ["19h30", "20h15", "21h00", "22h30", "23h15", "02h40", "03h30", "05h00"];
  }
  // Marques de véhicules d'époque
  else if (qLower.includes("véhicule") || qLower.includes("vehicule") || qLower.includes("voiture") || qLower.includes("marque")) {
    pool = ["Peugeot", "Citroën", "Mercedes", "Land Rover", "Volkswagen", "Ford"];
  }
  // Groupes politiques / idéologiques
  else if (qLower.includes("rouges") || qLower.includes("parti") || qLower.includes("mouvement")) {
    pool = ["royalistes", "sécessionnistes", "fédéralistes", "syndicalistes", "nationalistes"];
  }
  // Noms propres de militaires / Casques bleus / complices (1 ou 2 mots)
  else if (correctTokens.length >= 2) {
    pool = ["Kwame", "Mensah", "Joseph", "Okito", "Mpolo", "Kasavubu", "Kofi", "Annan"];
  } else {
    pool = ["Mobutu", "Tshombe", "Munongo", "Kasavubu", "Mpolo", "Okito", "Nendaka"];
  }

  // Filtrer tout doublon avec les vrais jetons
  const lowerCorrect = new Set(correctTokens.map((t) => t.toLowerCase()));
  const filtered = pool.filter((item) => !lowerCorrect.has(item.toLowerCase()));

  // Sélection déterministe basée sur l'ID de l'énigme pour éviter que l'ordre saute au re-render
  const countNeeded = Math.max(3, 6 - correctTokens.length);
  const picked: string[] = [];
  for (let i = 0; i < filtered.length && picked.length < countNeeded; i++) {
    picked.push(filtered[(i + seed) % filtered.length]);
  }
  return Array.from(new Set(picked));
}

function deterministicShuffle<T>(arr: T[], seedStr: string): T[] {
  const copy = [...arr];
  let seed = seedStr.split("").reduce((acc, c, i) => acc + c.charCodeAt(0) * (i + 1), 17);
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function TactileDeductionInput({
  enigmaId,
  question,
  expectedAnswerRaw,
  lang = "fr",
  onSubmitAnswer,
}: Props) {
  // Première variante valide définie par le créateur
  const canonicalAnswer = useMemo(() => {
    const first = (expectedAnswerRaw || "")
      .split(",")[0]
      .trim();
    return first;
  }, [expectedAnswerRaw]);

  // Découpage en étiquettes (ex: "Kojo Bonsu" -> ["Kojo", "Bonsu"] ; "21h45" -> ["21h45"])
  const targetTokens = useMemo(() => {
    if (!canonicalAnswer) return [];
    return canonicalAnswer.split(/\s+/).filter(Boolean);
  }, [canonicalAnswer]);

  const allChips = useMemo(() => {
    if (targetTokens.length === 0) return [];
    const distractors = generateDistractors(targetTokens, question, enigmaId);
    const combined = [...targetTokens, ...distractors].map((label, idx) => ({
      id: `${enigmaId}_chip_${idx}_${label}`,
      label,
    }));
    return deterministicShuffle(combined, enigmaId);
  }, [targetTokens, question, enigmaId]);

  const [selectedChipIds, setSelectedChipIds] = useState<string[]>([]);
  const [manualMode, setManualMode] = useState(targetTokens.length === 0);
  const [manualValue, setManualValue] = useState("");

  const slotCount = Math.max(1, targetTokens.length);

  const handleToggleChip = (chipId: string) => {
    tacticalAudio.playPaperRustle();
    setSelectedChipIds((prev) => {
      if (prev.includes(chipId)) {
        return prev.filter((id) => id !== chipId);
      }
      if (prev.length >= slotCount) {
        // Remplace le dernier emplacement si tous les trous sont déjà remplis
        return [...prev.slice(0, slotCount - 1), chipId];
      }
      return [...prev, chipId];
    });
  };

  const assembledText = selectedChipIds
    .map((id) => allChips.find((c) => c.id === id)?.label || "")
    .filter(Boolean)
    .join(" ");

  const finalValue = manualMode ? manualValue : assembledText;

  const handleValidate = () => {
    if (!finalValue.trim()) return;
    onSubmitAnswer(finalValue.trim());
  };

  return (
    <div className="space-y-3">
      {/* Input caché synchronisé pour conserver 100% de compatibilité avec checkAnswer existant */}
      <input type="hidden" data-enigma={enigmaId} value={finalValue} readOnly />

      {/* Bascule Tactile vs Clavier */}
      {targetTokens.length > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37] flex items-center gap-1.5 font-bold">
            <Tag size={11} />
            {lang === "fr" ? "Reconstitution du rapport" : "Report Reconstruction"}
          </span>
          <button
            type="button"
            onClick={() => setManualMode((m) => !m)}
            className="text-[10px] font-mono text-gray-400 hover:text-white flex items-center gap-1 underline"
          >
            <Keyboard size={11} />
            {manualMode
              ? lang === "fr"
                ? "Mode étiquettes"
                : "Tag mode"
              : lang === "fr"
                ? "Saisie libre"
                : "Type manually"}
          </button>
        </div>
      )}

      {!manualMode && targetTokens.length > 0 ? (
        <>
          {/* Zone de dépôt : emplacements du rapport officiel */}
          <div className="p-3 rounded-xl bg-[#0c0b07] border border-[#D4AF37]/35 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-mono uppercase tracking-widest text-gray-500">
                {lang === "fr"
                  ? `Pièce de conclusion (${selectedChipIds.length}/${slotCount})`
                  : `Conclusion slot (${selectedChipIds.length}/${slotCount})`}
              </span>
              {selectedChipIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedChipIds([])}
                  className="text-[10px] text-gray-400 hover:text-white flex items-center gap-1"
                >
                  <RotateCcw size={10} />
                  {lang === "fr" ? "Vider" : "Clear"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2 min-h-[38px] items-center">
              {Array.from({ length: slotCount }).map((_, slotIdx) => {
                const chipId = selectedChipIds[slotIdx];
                const chip = allChips.find((c) => c.id === chipId);
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    onClick={() => chipId && handleToggleChip(chipId)}
                    className={`min-w-[96px] h-9 px-3 rounded-lg font-mono text-xs font-bold transition-all flex items-center justify-center ${
                      chip
                        ? "bg-[#D4AF37] text-black border border-[#D4AF37] shadow-[0_0_12px_rgba(212,175,55,0.35)]"
                        : "bg-white/[0.03] border border-dashed border-white/25 text-gray-600"
                    }`}
                  >
                    {chip
                      ? chip.label
                      : lang === "fr"
                        ? `[ Indice ${slotIdx + 1} ]`
                        : `[ Clue ${slotIdx + 1} ]`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Banque d'étiquettes tactiles à toucher */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {allChips.map((chip) => {
              const isSelected = selectedChipIds.includes(chip.id);
              return (
                <motion.button
                  key={chip.id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => handleToggleChip(chip.id)}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs transition-all border ${
                    isSelected
                      ? "bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37] opacity-50"
                      : "bg-white/[0.06] border-white/15 text-gray-200 hover:border-[#D4AF37]/60 hover:bg-white/10"
                  }`}
                >
                  {chip.label}
                </motion.button>
              );
            })}
          </div>
        </>
      ) : (
        /* Mode saisie clavier libre (fallback ou préférence joueur) */
        <div className="flex border-b border-[#D4AF37]/50 focus-within:border-[#D4AF37] transition-colors pb-1">
          <span className="text-[#D4AF37] mr-2">{">"}</span>
          <input
            type="text"
            value={manualValue}
            onChange={(e) => setManualValue(e.target.value)}
            placeholder={lang === "fr" ? "ENTREZ LA CLÉ..." : "ENTER KEY..."}
            className="bg-transparent w-full text-white text-sm outline-none placeholder:text-gray-700 uppercase"
            onKeyDown={(e) => e.key === "Enter" && handleValidate()}
          />
        </div>
      )}

      <button
        type="button"
        disabled={!finalValue.trim()}
        onClick={handleValidate}
        className="w-full bg-[#D4AF37] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed text-black text-xs font-bold px-4 py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2 shadow-lg"
      >
        <FileCheck2 size={14} />
        {lang === "fr" ? "SCELLER LA DÉDUCTION" : "SEAL DEDUCTION"}
      </button>
    </div>
  );
}
