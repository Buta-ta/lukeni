// components/game/DialoguePlayer.tsx
"use client";

import React, { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase-browser";
import AnimatedPortrait from "./AnimatedPortrait";
import { motion, AnimatePresence } from "framer-motion";
import { X, Loader2, MessageCircle, Briefcase, Activity, ShieldAlert, Zap } from "lucide-react";
import { tacticalAudio } from "@/lib/game/tacticalAudio";

interface DialogueNodeData {
  id: string;
  dialogue_id: string;
  speaker_type: 'player' | 'npc';
  speaker_npc_id: string | null;
  text_fr: string;
  text_en: string | null;
  is_entry_point: boolean;
  auto_next_node_id: string | null;
  order_index: number;

  required_flag?: string | null;
  set_flag?: string | null;
  audio_url?: string | null;
  audio_url_fr?: string | null;
  audio_url_en?: string | null;
}

interface DialogueChoiceData {
  id: string;
  node_id: string;
  text_fr: string;
  text_en: string | null;
  next_node_id: string | null;
  required_evidence_id: string | null;
  unlocks_evidence_id: string | null;
  trigger_event_id: string | null;
  disappears_after_use: boolean;
  order_index: number;
  required_flag?: string | null;
  set_flag?: string | null;

}

interface Props {
  dialogueId: string;
  investigationId: string;
  lang?: 'fr' | 'en';
  preloadedData?: any;
  preloadedSpeakers?: any[];
  unlockedEvidenceIds?: string[];
  allEvidences?: any[];
  onClose: () => void;
  onUnlockEvidence?: (evidenceId: string) => void;
  onTriggerEvent?: (eventId: string) => void;
  onContradictionReward?: () => void;
  sessionId?: string;
  narrativeFlags?: string[];
  onSetFlag?: (flag: string) => void;

  onDialogueComplete?: () => void;
}

export default function DialoguePlayer({
  dialogueId,
  investigationId,
  lang = 'fr',
  preloadedData,
  preloadedSpeakers,
  unlockedEvidenceIds = [],
  allEvidences = [],
  onClose,
  onUnlockEvidence,
  onTriggerEvent,
  onContradictionReward,
  sessionId,
  narrativeFlags = [],
  onSetFlag,
  onDialogueComplete,
}: Props) {
  const [isLoading, setIsLoading] = useState(true);
  const [nodes, setNodes] = useState<DialogueNodeData[]>([]);
  const [choices, setChoices] = useState<DialogueChoiceData[]>([]);
  const [speakers, setSpeakers] = useState<any[]>([]);
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [displayedText, setDisplayedText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [usedChoiceIds, setUsedChoiceIds] = useState<string[]>([]);

  // ── Interrogatoire sous tension : Pouls / Sang-froid + Présentation de preuve ──
  const [stressLevel, setStressLevel] = useState(32);
  const [showSatchel, setShowSatchel] = useState(false);
  const [shakeModal, setShakeModal] = useState(false);
  const [objectionBanner, setObjectionBanner] = useState<{
    type: "hit" | "deflect";
    text: string;
  } | null>(null);
  const [rewardedEvidenceIds, setRewardedEvidenceIds] = useState<string[]>([]);

  const typingIntervalRef = useRef<NodeJS.Timeout | null>(null);



  // ✅ Marquer le dialogue comme complété en BDD
  const markDialogueComplete = async () => {
    console.log('🎯 [DIALOGUE] markDialogueComplete APPELÉ', { sessionId, dialogueId });

    if (!sessionId) {
      console.log('❌ [DIALOGUE] Pas de sessionId, abandon');
      return;
    }

    try {
      const { data: session } = await supabase
        .from('investigation_sessions')
        .select('completed_dialogues')
        .eq('id', sessionId)
        .single();

      const completed = session?.completed_dialogues || [];
      console.log('🔍 [DIALOGUE] completed_dialogues actuel:', completed);

      // ✅ Format canonique : dialogue_<id>_completed
      const completionKey = `dialogue_${dialogueId}_completed`;

      if (!completed.includes(completionKey)) {
        const updated = [...completed, completionKey];
        console.log('💾 [DIALOGUE] Sauvegarde:', { completionKey, updated });

        const { data, error } = await supabase
          .from('investigation_sessions')
          .update({ completed_dialogues: updated })
          .eq('id', sessionId)
          .select();

        if (error) {
          console.error('❌ [DIALOGUE] Erreur Supabase:', error);
        } else {
          console.log('✅ [DIALOGUE] Sauvegardé avec succès:', data);
          // ✅ Toujours appeler onDialogueComplete après sauvegarde réussie
          if (onDialogueComplete) {
            onDialogueComplete();
          }
        }
      } else {
        console.log('⚠️ [DIALOGUE] Déjà dans completed_dialogues, refresh quand même');
        // ✅ Appeler onDialogueComplete même si déjà en base
        // pour forcer le refresh du state React côté page
        if (onDialogueComplete) {
          onDialogueComplete();
        }
      }
    } catch (err) {
      console.error('❌ [DIALOGUE] Erreur catch:', err);
    }
  };
  // ── Chargement initial ──
  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      setIsLoading(true);

      // ✅ MODE INSTANTANÉ : Données préchargées (0 requête)
      if (preloadedData) {
        const nodesData = preloadedData.nodes || [];
        const choicesFromNodes = nodesData.flatMap((n: any) => n.choices || []);

        setNodes(nodesData);
        setChoices(choicesFromNodes);

        if (preloadedSpeakers && preloadedSpeakers.length > 0) {
          setSpeakers(preloadedSpeakers);
        } else {
          const { data: speakersData } = await supabase
            .from("investigation_dialogue_speakers")
            .select("*")
            .eq("investigation_id", investigationId);
          if (isMounted) setSpeakers(speakersData || []);
        }

        const entryId =
          preloadedData.entry_node_id ||
          nodesData.find((n: any) => n.is_entry_point)?.id ||
          nodesData[0]?.id ||
          null;

        if (isMounted) {
          setCurrentNodeId(entryId);
          setIsLoading(false);
        }
        return;
      }

      // ── MODE FALLBACK : Chargement depuis Supabase (4 requêtes) ──
      const { data: dialogueRow } = await supabase
        .from("investigation_dialogues")
        .select("*")
        .eq("id", dialogueId)
        .single();

      const { data: nodesData } = await supabase
        .from("investigation_dialogue_nodes")
        .select("*")
        .eq("dialogue_id", dialogueId)
        .order("order_index", { ascending: true });

      const nodeIds = (nodesData || []).map(n => n.id);
      let choicesData: DialogueChoiceData[] = [];
      if (nodeIds.length > 0) {
        const { data: ch } = await supabase
          .from("investigation_dialogue_choices")
          .select("*")
          .in("node_id", nodeIds)
          .order("order_index", { ascending: true });
        choicesData = ch || [];
      }

      const { data: speakersData } = await supabase
        .from("investigation_dialogue_speakers")
        .select("*")
        .eq("investigation_id", investigationId);

      if (!isMounted) return;

      setNodes(nodesData || []);
      setChoices(choicesData);
      setSpeakers(speakersData || []);

      const entryId =
        dialogueRow?.entry_node_id ||
        (nodesData || []).find(n => n.is_entry_point)?.id ||
        (nodesData || [])[0]?.id ||
        null;

      setCurrentNodeId(entryId);
      setIsLoading(false);
    };

    load();
    return () => { isMounted = false; };
  }, [dialogueId, investigationId, preloadedData, preloadedSpeakers]);

  const currentNode = nodes.find(n => n.id === currentNodeId) || null;

  const currentChoices = currentNode
    ? choices
      .filter(c => c.node_id === currentNode.id)
      .filter(c => !c.required_evidence_id || unlockedEvidenceIds.includes(c.required_evidence_id))
      .filter(c => !c.required_flag || (narrativeFlags || []).includes(c.required_flag))
      .filter(c => !usedChoiceIds.includes(c.id))
    : [];

  const speaker = currentNode?.speaker_npc_id
    ? speakers.find(s => s.id === currentNode.speaker_npc_id)
    : null;

  const fullText = currentNode
    ? (lang === 'fr' ? currentNode.text_fr : (currentNode.text_en || currentNode.text_fr)) || ''
    : '';


  const currentAudioUrl = currentNode
    ? lang === "fr"
      ? currentNode.audio_url_fr ||
      currentNode.audio_url ||
      null
      : currentNode.audio_url_en ||
      currentNode.audio_url_fr ||
      currentNode.audio_url ||
      null
    : null;

  const isNpcTurn = currentNode?.speaker_type === "npc";


  useEffect(() => {
    setIsSpeaking(Boolean(isNpcTurn && currentAudioUrl));
  }, [
    currentNodeId,
    isNpcTurn,
    currentAudioUrl,
    lang,
  ]);

  // ── Effet machine à écrire (uniquement pour les répliques PNJ) ──
  useEffect(() => {
    if (!currentNode) return;
    setDisplayedText('');
    setIsTyping(true);

    let i = 0;
    if (typingIntervalRef.current) clearInterval(typingIntervalRef.current);

    typingIntervalRef.current = setInterval(() => {
      i++;
      setDisplayedText(fullText.slice(0, i));
      if (i >= fullText.length) {
        if (typingIntervalRef.current) clearInterval(typingIntervalRef.current);
        setIsTyping(false);
      }
    }, 25);

    return () => {
      if (typingIntervalRef.current) clearInterval(typingIntervalRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNodeId]);

  const skipTyping = () => {
    if (isTyping) {
      if (typingIntervalRef.current) clearInterval(typingIntervalRef.current);
      setDisplayedText(fullText);
      setIsTyping(false);
    }
  };

  // ── Avancer après une réplique NPC (clic sur la bulle) ──
  const handleContinue = () => {
    if (isTyping) { skipTyping(); return; }
    if (!currentNode) return;

    if (currentNode.speaker_type === 'npc') {
      if (currentNode.auto_next_node_id) {
        goToNode(currentNode.auto_next_node_id);
      } else {

        console.log('🏁 [DIALOGUE] Fin du dialogue (NPC sans auto_next)');
        // ✅ Dialogue terminé
        markDialogueComplete();
        onClose();
      }
    }
  };

  // ✅ Navigation vers un nœud en vérifiant les flags conditionnels
  const goToNode = (nodeId: string) => {
    const target = nodes.find(n => n.id === nodeId);
    // Si le nœud cible a un required_flag non satisfait → le sauter (trouver le suivant ou terminer)
    if (target?.required_flag && !(narrativeFlags || []).includes(target.required_flag)) {
      // Chercher un nœud alternatif : le premier nœud non conditionnel du dialogue
      const fallback = nodes.find(n => !n.required_flag || (narrativeFlags || []).includes(n.required_flag));
      if (fallback) {
        setCurrentNodeId(fallback.id);
      } else {
        markDialogueComplete();
        onClose();
      }
      return;
    }
    setCurrentNodeId(nodeId);
  };

  const handleChoiceClick = (choice: DialogueChoiceData) => {

    if (choice.set_flag && onSetFlag) onSetFlag(choice.set_flag);
    if (choice.unlocks_evidence_id) onUnlockEvidence?.(choice.unlocks_evidence_id);
    if (choice.trigger_event_id) onTriggerEvent?.(choice.trigger_event_id);
    if (choice.disappears_after_use) setUsedChoiceIds(prev => [...prev, choice.id]);

    if (choice.next_node_id) {
      goToNode(choice.next_node_id);
    } else {
      console.log('🏁 [DIALOGUE] Fin du dialogue (choix sans next_node)');
      // ✅ Dialogue terminé
      markDialogueComplete();
      onClose();
    }
  };

  // Preuves disponibles dans la sacoche du joueur
  const collectedEvidenceObjects = allEvidences.filter((ev) =>
    unlockedEvidenceIds.includes(ev.id)
  );

  // Vérifie si une preuve présentée contredit / confronte l'interlocuteur actuel
  const handlePresentEvidence = (evidence: any) => {
    setShowSatchel(false);

    // 1. Si un choix sur le nœud courant ou suivant attendait exactement cette preuve -> le déclencher !
    const matchingChoice = choices.find(
      (c) => c.required_evidence_id === evidence.id && !usedChoiceIds.includes(c.id)
    );
    if (matchingChoice) {
      tacticalAudio.playBreakthrough();
      setStressLevel((s) => Math.min(98, s + 42));
      setShakeModal(true);
      setTimeout(() => setShakeModal(false), 550);
      setObjectionBanner({
        type: "hit",
        text:
          lang === "fr"
            ? `⚡ OBJECTION DÉCISIVE ! Preuve « ${evidence.name_fr || "Indice"} » acceptée !`
            : `⚡ DECISIVE OBJECTION! Evidence "${evidence.name_en || evidence.name_fr || "Clue"}" accepted!`,
      });
      setTimeout(() => setObjectionBanner(null), 3200);
      handleChoiceClick(matchingChoice);
      return;
    }

    // 2. Analyse contextuelle de l'interlocuteur et de la réplique (ex: Monsieur X + cigarettes Belga, Colonel M + ordre/télégramme, etc.)
    const speakerName = (speaker?.name_fr || "").toLowerCase();
    const evName = (evidence.name_fr || "").toLowerCase();
    const lineLower = fullText.toLowerCase();

    const isContextualHit =
      (speakerName.includes("monsieur x") &&
        (evName.includes("cigarette") || evName.includes("belga") || evName.includes("télégramme") || evName.includes("telegramme"))) ||
      (speakerName.includes("colonel") &&
        (evName.includes("ordre") || evName.includes("cartouche") || evName.includes("transfert") || evName.includes("télégramme"))) ||
      (evName.split(" ").some((w: string) => w.length >= 5 && lineLower.includes(w)));

    if (isContextualHit) {
      tacticalAudio.playBreakthrough();
      setStressLevel((s) => Math.min(98, s + 38));
      setShakeModal(true);
      setTimeout(() => setShakeModal(false), 550);

      const firstTime = !rewardedEvidenceIds.includes(evidence.id);
      if (firstTime) {
        setRewardedEvidenceIds((prev) => [...prev, evidence.id]);
        onContradictionReward?.();
      }

      setObjectionBanner({
        type: "hit",
        text:
          lang === "fr"
            ? `⚡ CONTRADICTION ! Son pouls s'emballe face à « ${evidence.name_fr} »${firstTime ? " (+3 Cauris)" : ""} !`
            : `⚡ CONTRADICTION! Pulse spikes at "${evidence.name_en || evidence.name_fr}"${firstTime ? " (+3 Cauris)" : ""}!`,
      });
    } else {
      tacticalAudio.playSpottedAlert();
      setStressLevel((s) => Math.min(85, s + 12));
      setObjectionBanner({
        type: "deflect",
        text:
          lang === "fr"
            ? `« ${evidence.name_fr || "Cette pièce"} » ne suffit pas à le faire craquer sur cette déclaration.`
            : `"${evidence.name_en || evidence.name_fr || "This item"}" doesn't break their statement here.`,
      });
    }
    setTimeout(() => setObjectionBanner(null), 3400);
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center">
        <Loader2 className="animate-spin text-teal-500" size={40} />
      </div>
    );
  }

  if (!currentNode) {
    return (
      <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center">
        <div className="bg-[#111] p-6 rounded-xl border border-white/10 text-center">
          <p className="text-gray-400 text-sm mb-4">
            {lang === 'fr' ? "Ce dialogue est vide." : "This dialogue is empty."}
          </p>
          <button onClick={onClose} className="px-4 py-2 bg-white/10 rounded-lg text-white text-sm">
            {lang === 'fr' ? 'Fermer' : 'Close'}
          </button>
        </div>
      </div>
    );
  }



  return (
    <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <button
        onClick={onClose}
        className="absolute top-4 right-4 text-white/70 hover:text-white bg-black/50 rounded-full p-2 z-10"
      >
        <X size={18} />
      </button>

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{
          opacity: 1,
          y: 0,
          x: shakeModal ? [0, -10, 10, -8, 8, -4, 4, 0] : 0,
        }}
        exit={{ opacity: 0, y: 30 }}
        transition={{ duration: shakeModal ? 0.45 : 0.25 }}
        className="w-full max-w-xl bg-[#0d0d0d] border border-white/15 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* ── En-tête speaker + Moniteur de Tension / Pouls (2080 Psych-Scanner) ── */}
        <div className="flex items-center justify-between gap-3 p-4 border-b border-white/10 bg-white/5">
          <div className="flex items-center gap-3 min-w-0">
            {isNpcTurn ? (
              <AnimatedPortrait
                avatarUrl={speaker?.avatar_url}
                name={
                  speaker
                    ? lang === "fr"
                      ? speaker.name_fr
                      : speaker.name_en || speaker.name_fr
                    : undefined
                }
                role={
                  speaker
                    ? lang === "fr"
                      ? speaker.role_fr
                      : speaker.role_en || speaker.role_fr
                    : undefined
                }
                audioUrl={currentAudioUrl}
                isSpeaking={isNpcTurn && isSpeaking}
              />
            ) : (
              <>
                <div className="w-10 h-10 rounded-full bg-teal-500/20 flex items-center justify-center text-teal-400">
                  <MessageCircle size={18} />
                </div>

                <div>
                  <p className="text-sm font-bold text-white">
                    {lang === "fr" ? "Vous" : "You"}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Jauge de Sang-froid / Pouls + Bouton "Présenter une preuve" */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {isNpcTurn && (
              <div
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[10px] ${
                  stressLevel >= 70
                    ? "bg-red-500/15 border-red-500/40 text-red-400"
                    : stressLevel >= 45
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                      : "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                }`}
                title={lang === "fr" ? "Tension psychologique de l'interlocuteur" : "Subject stress level"}
              >
                <Activity size={12} className={stressLevel >= 70 ? "animate-ping" : "animate-pulse"} />
                <span>{62 + Math.round(stressLevel * 0.75)} BPM</span>
              </div>
            )}

            {collectedEvidenceObjects.length > 0 && (
              <button
                onClick={() => setShowSatchel((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                  showSatchel
                    ? "bg-[#D4AF37] text-black border-[#D4AF37]"
                    : "bg-[#D4AF37]/15 text-[#D4AF37] border-[#D4AF37]/40 hover:bg-[#D4AF37]/25"
                }`}
                title={
                  lang === "fr"
                    ? "Confronter l'interlocuteur avec une preuve de votre sacoche"
                    : "Present evidence from your satchel"
                }
              >
                <Briefcase size={13} />
                <span>
                  {lang === "fr" ? "Objecter" : "Present"} ({collectedEvidenceObjects.length})
                </span>
              </button>
            )}
          </div>
        </div>

        {/* ── Bannière d'objection / réaction psychologique ── */}
        <AnimatePresence>
          {objectionBanner && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-4 py-2.5 text-xs font-mono font-bold flex items-center gap-2 border-b ${
                objectionBanner.type === "hit"
                  ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                  : "bg-white/5 border-white/10 text-gray-300"
              }`}
            >
              {objectionBanner.type === "hit" ? (
                <Zap size={14} className="text-amber-400 flex-shrink-0" />
              ) : (
                <ShieldAlert size={14} className="text-gray-400 flex-shrink-0" />
              )}
              <span>{objectionBanner.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Tiroir Sacoche : présenter une pièce à conviction sous le nez du PNJ ── */}
        <AnimatePresence>
          {showSatchel && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-b border-[#D4AF37]/30 bg-[#14120a] p-3.5 overflow-hidden"
            >
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37] mb-2.5 font-bold">
                ⚡ {lang === "fr"
                  ? "Choisissez une preuve à mettre sous les yeux de votre interlocuteur :"
                  : "Select an evidence item to confront the speaker:"}
              </p>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {collectedEvidenceObjects.map((ev) => (
                  <button
                    key={ev.id}
                    onClick={() => handlePresentEvidence(ev)}
                    className="flex-shrink-0 w-28 p-2 rounded-xl bg-black/70 border border-white/15 hover:border-[#D4AF37] hover:bg-[#D4AF37]/10 transition-all text-left group"
                  >
                    <div className="w-full h-14 rounded-lg bg-black overflow-hidden mb-1.5 flex items-center justify-center border border-white/5">
                      {ev.media_type === "image" && ev.media_url ? (
                        <img
                          src={ev.media_url}
                          alt=""
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <span className="text-lg">📄</span>
                      )}
                    </div>
                    <p className="text-[10px] font-mono text-gray-200 truncate group-hover:text-[#D4AF37] font-bold">
                      {lang === "fr" ? ev.name_fr : ev.name_en || ev.name_fr}
                    </p>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Réplique PNJ (machine à écrire) ── */}
        {isNpcTurn && (
          <div className="p-5 min-h-[100px] cursor-pointer" onClick={handleContinue}>
            <p className="text-white text-sm leading-relaxed whitespace-pre-wrap">
              {displayedText}
              {isTyping && <span className="animate-pulse">▌</span>}
            </p>
            {!isTyping && (
              <p className="text-[10px] text-gray-500 mt-3 text-right animate-pulse">
                {lang === 'fr' ? 'Cliquez pour continuer ▸' : 'Click to continue ▸'}
              </p>
            )}
          </div>
        )}

        {/* ── Choix du joueur ── */}
        {!isNpcTurn && (
          <div className="p-4 space-y-2">
            <p className="text-[10px] text-gray-500 font-bold uppercase mb-2">
              {lang === 'fr' ? 'Que répondez-vous ?' : 'How do you respond?'}
            </p>
            <AnimatePresence>
              {currentChoices.map(choice => (
                <motion.button
                  key={choice.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  onClick={() => handleChoiceClick(choice)}
                  className="w-full text-left px-4 py-3 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-lg text-sm text-blue-100 transition-colors"
                >
                  {lang === 'fr' ? choice.text_fr : (choice.text_en || choice.text_fr)}
                </motion.button>
              ))}
            </AnimatePresence>
            {currentChoices.length === 0 && (
              <div className="text-center py-4">
                <p className="text-gray-500 text-xs italic mb-3">
                  {lang === 'fr' ? "Vous n'avez rien à répondre." : "You have nothing to say."}
                </p>
                <button onClick={onClose} className="px-4 py-2 bg-white/10 rounded-lg text-white text-xs">
                  {lang === 'fr' ? 'Fermer' : 'Close'}
                </button>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}