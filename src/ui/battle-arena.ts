import { fxCanvas } from '../art/fx-canvas';
import { audioEngine } from '../engine/audio';
import {
  buildProgressiveSpellingMask,
  countRevealableLetters,
} from '../engine/spelling-diff';
import {
  advanceBattleStep,
  finalizeBattleSession,
  startGymBattle,
  submitBattleChoice,
  submitBattleSpelling,
  type ActiveBattleSession,
} from '../game/battle-controller';
import { BADGES, getRealmForGym, GYMS, STARTERS } from '../game/world';
import type {
  BattleOutcomeSummary,
  GameDataBundle,
  GymId,
  SaveData,
} from '../types';
import {
  bindBgmPopoverEvents,
  escHtml,
  formatWordFormsHtml,
  renderBgmButton,
  renderSyllableBadge,
} from './helpers';
import {
  bindRemediationEvents,
  canAdvanceAfterRemediation,
  createRemediationState,
  formatFilledClozeSentenceHtml,
  formatMaskedProseHtml,
  getRemediationTarget,
  hasSentenceStemFormat,
  renderRemediationExampleBoxHtml,
  renderRemediationSpellBoxHtml,
  type RemediationState,
} from './remediation';

export function renderBattleArena(
  root: HTMLElement,
  gymId: GymId,
  isBoss: boolean,
  save: SaveData,
  bundle: GameDataBundle,
  onExit: () => void,
  onOpenReview: () => void,
): void {
  const session: ActiveBattleSession = startGymBattle(gymId, isBoss, save, bundle);
  const gym = GYMS[gymId];
  const realm = getRealmForGym(gymId);
  const starter = STARTERS[save.companion.activeStarter];
  const stage = save.companion.starterStage[starter.id] || 1;
  const evo = starter.evolutions[stage];

  let revealCount = 0;
  let usedHint = false;
  let assembledIndices: number[] = [];
  let forceKeyboardForSyllable = false;
  let remState: RemediationState = createRemediationState(false);
  let outcome: BattleOutcomeSummary | null = null;
  let keyHandler: ((e: KeyboardEvent) => void) | null = null;

  const cleanupKeys = () => {
    if (keyHandler) {
      window.removeEventListener('keydown', keyHandler);
      keyHandler = null;
    }
  };

  const playCurrentAudio = (slow = false) => {
    const prompt = session.queue[session.cursor];
    if (!prompt) return;
    const rate = slow ? 0.82 : save.profile.speechRate || 1;
    void audioEngine.playWordUs(prompt.item.id, prompt.item.headword, rate);
  };

  const resetPromptLocalState = () => {
    revealCount = 0;
    usedHint = false;
    assembledIndices = [];
    forceKeyboardForSyllable = false;
    remState = createRemediationState(false);
  };

  const renderOutcome = (res: BattleOutcomeSummary) => {
    cleanupKeys();
    const accPct = Math.round(res.accuracy * 100);
    const evoBanner = res.evolvedTo
      ? (() => {
          const st = STARTERS[res.evolvedTo.starter];
          const newEvo = st.evolutions[res.evolvedTo.to];
          return `
            <div class="evolution-ceremony">
              <div class="evo-spark-tag">✨ 词灵形态进化成功 ✨</div>
              <img src="${newEvo.art}" alt="${escHtml(newEvo.name)}" width="180" height="180" class="evo-pop-img" />
              <h3>${escHtml(st.evolutions[res.evolvedTo.from].name)} → <span class="grad-text">${escHtml(newEvo.name)}</span></h3>
              <p>${escHtml(newEvo.tierLabel)} · “${escHtml(newEvo.quote)}”</p>
            </div>`;
        })()
      : '';

    const unlockBanner = res.unlockedStarter
      ? `<div class="unlock-starter-banner">🎉 新伙伴加入队伍：<b>${escHtml(STARTERS[res.unlockedStarter].name)}</b>！可在首页随时切换出战！</div>`
      : '';

    const badgesHtml =
      res.unlockedBadges.length > 0
        ? `<div class="earned-badges-row">
            ${res.unlockedBadges
              .map((bid) => {
                const b = BADGES.find((x) => x.id === bid);
                return b ? `<span class="earned-badge-pill">${b.icon} ${escHtml(b.title)}</span>` : '';
              })
              .join('')}
          </div>`
        : '';

    root.innerHTML = `
      <div class="outcome-shell" style="background-image:linear-gradient(180deg, rgba(10,16,34,0.86), rgba(10,16,34,0.96)), url('${realm.backdrop}')">
        <div class="card-glass outcome-card">
          <div class="pill-badge">${res.isBoss ? '👑 道馆王挑战战报' : '⚔️ 道馆探索捷报'}</div>
          <h2>${escHtml(gym.name)} · 通关完成！</h2>
          ${evoBanner}
          ${unlockBanner}
          ${badgesHtml}

          <div class="outcome-stats-grid">
            <div class="stat-box"><span>首次正确率</span><strong>${accPct}%</strong></div>
            <div class="stat-box"><span>新学词条</span><strong>+${res.newLearned}</strong></div>
            <div class="stat-box"><span>净化迷雾词</span><strong>${res.mistPurified}</strong></div>
            <div class="stat-box"><span>获得星能</span><strong>+${res.starEnergyEarned} ⚡</strong></div>
          </div>

          ${
            res.mistAdded > 0
              ? `<div class="mist-notice">🧪 本轮有 <b>${res.mistAdded}</b> 个生疏词化作「迷雾词灵」进入净化舱，随时可以去净化中心巩固收服！</div>`
              : `<div class="ok-notice">🌟 全程零新增迷雾词，记忆非常扎实！</div>`
          }

          <div class="outcome-actions">
            <button class="btn btn-primary btn-lg" id="btn-again">⚔️ 再来一轮本道馆</button>
            ${
              res.mistAdded > 0
                ? `<button class="btn btn-secondary btn-lg" id="btn-go-purify">🧪 立刻去净化错词</button>`
                : ''
            }
            <button class="btn btn-ghost btn-lg" id="btn-back-hub">🗺️ 返回星穹地图</button>
          </div>
        </div>
      </div>
    `;

    if (res.evolvedTo) {
      audioEngine.playSfx('evolve');
      fxCanvas.evolutionShower();
    } else {
      audioEngine.playSfx('purify');
      fxCanvas.burst(starter.accentColor, 36, 0.35);
    }

    root.querySelector('#btn-again')?.addEventListener('click', () => {
      renderBattleArena(root, gymId, isBoss, save, bundle, onExit, onOpenReview);
    });
    root.querySelector('#btn-go-purify')?.addEventListener('click', onOpenReview);
    root.querySelector('#btn-back-hub')?.addEventListener('click', onExit);
  };

  const draw = (shouldAutoPlayAudio = false) => {
    if (outcome) {
      renderOutcome(outcome);
      return;
    }

    const prompt = session.queue[session.cursor];
    if (!prompt) {
      outcome = finalizeBattleSession(session, save);
      renderOutcome(outcome);
      return;
    }

    const item = prompt.item;
    const hpPct = Math.max(0, Math.round((session.monsterHp / Math.max(1, session.monsterMaxHp)) * 100));
    const progressPct = Math.round((session.cursor / Math.max(1, session.queue.length)) * 100);
    const isSpellingMode =
      prompt.format === 'full_spelling' ||
      prompt.format === 'first_letter_cloze' ||
      (prompt.format === 'syllable_spell' && forceKeyboardForSyllable);
    const hasUkDiff = audioEngine.hasUkDiffClip(item.id);
    const revealMax = countRevealableLetters(prompt.correctAnswer);
    const isWrong = Boolean(session.answeredCurrent && session.lastResult && !session.lastResult.correct);
    const remTarget = getRemediationTarget({ prompt, item, usUkVariants: bundle.usUkVariants });
    const isEnglishChoiceFormat =
      prompt.format === 'cloze_choice' ||
      prompt.format === 'word_form_forge' ||
      prompt.format === 'confusable_duel';
    const nextReadyLabel =
      session.cursor + 1 >= session.queue.length ? '🏆 查看本场战报 →' : '下一题 · 继续 → (Enter / 空格)';

    // Build interactive question area (or disabled answered choice review)
    let interactionHtml = '';
    if (!session.answeredCurrent) {
      if (prompt.choices && prompt.choices.length > 0) {
        interactionHtml = `
          <div class="choice-grid">
            ${prompt.choices
              .map(
                (c, idx) => `
              <button class="choice-btn" data-choice-id="${escHtml(c.id)}">
                <span class="choice-key">${idx + 1}</span>
                <span class="choice-main">
                  <span>${escHtml(c.label)}</span>
                  ${c.sublabel ? `<small class="choice-pos">${escHtml(c.sublabel)}</small>` : ''}
                </span>
              </button>`,
              )
              .join('')}
          </div>`;
      } else if (prompt.format === 'syllable_spell' && prompt.syllableBlocks && !forceKeyboardForSyllable) {
        const assembledText = assembledIndices.map((i) => prompt.syllableBlocks![i]).join('');
        interactionHtml = `
          <div class="syllable-builder">
            <div class="syl-assembled-box">${assembledText ? escHtml(assembledText) : '<span class="muted-placeholder">点击下方音节块拼出单词…</span>'}</div>
            <div class="syl-tiles">
              ${prompt.syllableBlocks
                .map((blk, i) => {
                  const used = assembledIndices.includes(i);
                  return `<button class="syl-tile ${used ? 'used' : ''}" data-syl-idx="${i}" ${used ? 'disabled' : ''}>${escHtml(blk)}</button>`;
                })
                .join('')}
            </div>
            <div class="spell-tool-row">
              <button class="btn btn-ghost btn-sm" id="btn-syl-undo">⌫ 退格</button>
              <button class="btn btn-ghost btn-sm" id="btn-syl-clear">🔄 清空</button>
              <button class="btn btn-ghost btn-sm" id="btn-switch-kbd">⌨️ 切换全手动键盘</button>
              <button class="btn btn-primary" id="btn-syl-submit" ${assembledIndices.length === 0 ? 'disabled' : ''}>⚡ 确认发射</button>
            </div>
          </div>`;
      } else {
        const maskStr =
          prompt.format === 'first_letter_cloze'
            ? buildProgressiveSpellingMask(prompt.correctAnswer, Math.max(1, revealCount))
            : revealCount > 0
              ? buildProgressiveSpellingMask(prompt.correctAnswer, revealCount)
              : '';
        interactionHtml = `
          <form class="manual-spell-form" id="battle-spell-form" autocomplete="off">
            ${maskStr ? `<div class="spell-mask-preview">提示框架：<code>${escHtml(maskStr)}</code></div>` : ''}
            <input
              type="text"
              id="battle-spell-input"
              class="spell-input"
              placeholder="${prompt.format === 'first_letter_cloze' ? `请输入以 "${prompt.firstLetterHint || ''}" 开头的完整单词…` : '手动输入完整英文拼写（按 Enter 提交）…'}"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              inputmode="latin"
            />
            <div class="spell-tool-row">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-hint-letter" ${revealCount >= revealMax ? 'disabled' : ''}>💡 提示 +1 字母</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-give-up">👀 直接看答案</button>
              <button type="submit" class="btn btn-primary">⚡ 确认拼写</button>
            </div>
          </form>`;
      }
    } else if (prompt.choices && prompt.choices.length > 0 && isWrong) {
      interactionHtml = `
        <div class="choice-grid">
          ${prompt.choices
            .map((c, idx) => {
              const cls = c.isCorrect ? 'is-correct' : 'is-muted';
              const labelHtml =
                c.isCorrect && isEnglishChoiceFormat
                  ? `<span data-remediation-mask="word">${escHtml(c.label)}</span>`
                  : escHtml(c.label);
              return `
                <button class="choice-btn ${cls}" disabled>
                  <span class="choice-key">${idx + 1}</span>
                  <span class="choice-main">
                    <span>${labelHtml}</span>
                    ${c.sublabel ? `<small class="choice-pos">${escHtml(c.sublabel)}</small>` : ''}
                  </span>
                </button>`;
            })
            .join('')}
        </div>`;
    }

    // Build permanent post-answer review card (manual Continue!)
    let feedbackHtml = '';
    if (session.answeredCurrent && session.lastResult) {
      const r = session.lastResult;
      const diffHtml = r.spellingGrade
        ? `<div class="lcs-diff-box">
            <span class="lcs-label">拼写核对：</span>
            <span class="lcs-segs"${isWrong ? ' data-remediation-mask="word"' : ''}>
              ${r.spellingGrade.segments
                .map((seg) => `<span class="lcs-${seg.status}">${escHtml(seg.text)}</span>`)
                .join('')}
            </span>
            ${
              r.spellingGrade.variantNote
                ? `<div class="variant-ok-badge">🌍 ${escHtml(r.spellingGrade.variantNote)}</div>`
                : ''
            }
          </div>`
        : '';

      const confHtml =
        item.confusables.length > 0
          ? `<div class="fb-conf-box">
              <b>⚠️ 易混对比：</b>
              ${item.confusables
                .map((c) => {
                  const wordHtml = isWrong ? formatMaskedProseHtml(c.word, remTarget.maskWords) : escHtml(c.word);
                  const cnHtml = isWrong ? formatMaskedProseHtml(c.cn, remTarget.maskWords) : escHtml(c.cn);
                  const noteHtml = isWrong ? formatMaskedProseHtml(c.diff_note, remTarget.maskWords) : escHtml(c.diff_note);
                  return `<span><code>${wordHtml}</code>（${cnHtml}）— ${noteHtml}</span>`;
                })
                .join('<br/>')}
            </div>`
          : '';

      feedbackHtml = `
        <div class="feedback-panel ${r.correct ? 'is-ok' : 'is-wrong'}">
          <div class="fb-banner">
            <strong>
              ${
                r.correct
                  ? r.purifiedMist
                    ? '✨ 精准命中！成功净化一只迷雾词灵！'
                    : '✅ 回答正确！词灵星能充能成功！'
                  : '🌀 没关系，已将它收入迷雾队列，几题后会再考一次帮你拿下！'
              }
            </strong>
            ${r.trapNote ? `<div class="trap-alert">💡 错选辨析：${isWrong ? formatMaskedProseHtml(r.trapNote, remTarget.maskWords) : escHtml(r.trapNote)}</div>` : ''}
          </div>

          ${diffHtml}

          <div class="fb-word-header">
            <div>
              <div class="fb-headword">${isWrong ? `<span data-remediation-mask="word">${escHtml(item.headword)}</span>` : escHtml(item.headword)} <span class="fb-pos">${escHtml(item.pos)}</span></div>
              <div class="fb-syl-row">${isWrong ? `<span data-remediation-mask="word">${renderSyllableBadge(item)}</span>` : renderSyllableBadge(item)} <span class="fb-ipa">${escHtml(item.us_ipa)}${item.uk_ipa ? ` · UK ${escHtml(item.uk_ipa)}` : ''}</span></div>
            </div>
            <div class="fb-audio-btns">
              <button class="btn btn-secondary btn-sm" data-audio="us">🔊 美音 (R)</button>
              <button class="btn btn-ghost btn-sm" data-audio="slow">🐢 慢速</button>
              ${hasUkDiff ? `<button class="btn btn-ghost btn-sm" data-audio="uk">🇬🇧 英音对比</button>` : ''}
            </div>
          </div>

          <div class="fb-meaning">
            <div><b>中文释义：</b>${escHtml(item.cn_gloss)}</div>
            <div class="fb-en-gloss"><b>英文释义：</b>${isWrong ? formatMaskedProseHtml(item.en_gloss, remTarget.maskWords) : escHtml(item.en_gloss)}</div>
          </div>

          <div class="fb-memory-tip">💡 <b>速记口诀：</b>${isWrong ? formatMaskedProseHtml(item.memory_tip, remTarget.maskWords) : escHtml(item.memory_tip)}</div>

          ${formatWordFormsHtml(item, isWrong)}

          <div class="fb-example">
            <div><b>中考例句：</b>${isWrong ? formatFilledClozeSentenceHtml(item.cloze.sentence, item.cloze.answer, true) : escHtml(item.cloze.sentence.replace('_____', item.cloze.answer))}</div>
            <div class="fb-example-cn">${escHtml(item.cloze.cn_translation)}</div>
          </div>

          ${
            item.collocations.length > 0
              ? `<div class="fb-colls"><b>常考搭配：</b>${item.collocations.map((c) => `<span class="coll-tag"${isWrong ? ' data-remediation-mask="word"' : ''}>${escHtml(c)}</span>`).join('')}</div>`
              : ''
          }
          ${item.us_uk_note ? `<div class="fb-usuk">🌍 ${isWrong ? `<span data-remediation-mask="word">${escHtml(item.us_uk_note)}</span>` : escHtml(item.us_uk_note)}</div>` : ''}
          ${confHtml}

          ${isWrong ? renderRemediationSpellBoxHtml(remState, remTarget.targetHint, 'battle') : ''}

          <button class="btn btn-primary btn-lg btn-full continue-cta" id="btn-battle-next" ${isWrong && !remState.passed ? 'disabled aria-disabled="true"' : ''}>
            ${isWrong && !remState.passed ? '🔒 请先完成上方拼写纠错才能继续' : nextReadyLabel}
          </button>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="battle-shell" style="background-image:linear-gradient(180deg, rgba(9,15,32,0.84) 0%, rgba(9,15,32,0.92) 100%), url('${realm.backdrop}')">
        <header class="battle-topbar card-glass">
          <button class="btn btn-ghost btn-sm" id="btn-battle-quit">← 退出道馆</button>
          <div class="battle-title-mid">
            <strong>${escHtml(gym.name)}${isBoss ? ' · 👑 道馆王战' : ''}</strong>
            <span>进度 ${session.cursor + 1} / ${session.queue.length} · 连击 ${session.streak} 🔥</span>
          </div>
          <div class="battle-top-right">
            <span class="calm-pill">无倒计时</span>
            ${renderBgmButton(save)}
          </div>
        </header>

        <div class="progress-track"><div class="progress-fill gold" style="width:${progressPct}%"></div></div>

        <section class="arena-stage card-glass">
          <div class="fighter-box ally ${session.answeredCurrent && session.lastResult?.correct ? 'anim-attack' : ''}">
            <img src="${evo.art}" alt="${escHtml(evo.name)}" width="112" height="112" />
            <div class="fighter-meta">
              <strong>${escHtml(evo.name)}</strong>
              <small>⚡ 星能 +${session.starEnergyEarned}</small>
            </div>
          </div>
          <div class="vs-badge">${prompt.isRequeueMist ? '🧪 迷雾复测' : isBoss ? 'BOSS' : 'VS'}</div>
          <div class="fighter-box enemy ${session.answeredCurrent && session.lastResult?.correct ? 'anim-hit' : ''}">
            <div class="fighter-meta right">
              <strong>${isBoss ? escHtml(gym.bossName) : '野生迷雾词灵'}</strong>
              <div class="hp-bar"><div class="hp-fill" style="width:${hpPct}%"></div></div>
            </div>
            <img src="./assets/art/pet-mist-boss.webp" alt="迷雾词灵" width="112" height="112" />
          </div>
        </section>

        <section class="prompt-card card-glass ${isWrong && !remState.passed && remState.masked ? 'is-remediation-masked' : ''}">
          <div class="prompt-header-row">
            <span class="format-tag">${escHtml(prompt.promptHeading)}</span>
            <div class="prompt-audio-row">
              <button class="btn btn-secondary btn-sm" data-audio="us">🔊 美音 (R)</button>
              <button class="btn btn-ghost btn-sm" data-audio="slow">🐢 0.85x</button>
              ${hasUkDiff ? `<button class="btn btn-ghost btn-sm" data-audio="uk">🇬🇧 英音</button>` : ''}
            </div>
          </div>

          <div class="prompt-stem">
            ${
              prompt.format === 'audio_to_cn' || prompt.format === 'en_to_cn_context'
                ? `<div class="big-word"${isWrong ? ' data-remediation-mask="word"' : ''}>${escHtml(prompt.stem)}</div>
                   ${save.profile.showSyllablesInBattle ? `<div class="prompt-syl-line">${isWrong ? `<span data-remediation-mask="word">${renderSyllableBadge(item)}</span>` : renderSyllableBadge(item)} <span class="muted-ipa">${escHtml(item.us_ipa)}</span></div>` : ''}`
                : `<div class="prompt-instruction">${escHtml(prompt.stem)}</div>
                   ${prompt.stemHint ? `<div class="prompt-subhint">${escHtml(prompt.stemHint)}</div>` : ''}`
            }
            ${
              isWrong && hasSentenceStemFormat(prompt.format)
                ? `<div class="prompt-sentence">${formatFilledClozeSentenceHtml(item.cloze.sentence, item.cloze.answer, true, prompt.format === 'en_to_cn_context')}</div>
                   <div class="prompt-sentence-cn remediation-sentence-cn" data-remediation="sentence-cn">${escHtml(item.cloze.cn_translation)}</div>`
                : isWrong
                  ? renderRemediationExampleBoxHtml(item)
                  : `${prompt.sentence ? `<div class="prompt-sentence">${escHtml(prompt.sentence)}</div>` : ''}
                     ${
                       prompt.sentenceCn &&
                       (prompt.format === 'cloze_choice' ||
                         prompt.format === 'first_letter_cloze' ||
                         prompt.format === 'full_spelling' ||
                         prompt.format === 'confusable_duel')
                         ? `<div class="prompt-sentence-cn">${escHtml(prompt.sentenceCn)}</div>`
                         : ''
                     }`
            }
          </div>

          ${interactionHtml}
          ${feedbackHtml}
        </section>
      </div>
    `;

    bindBgmPopoverEvents(root, save);

    root.querySelector('#btn-battle-quit')?.addEventListener('click', () => {
      cleanupKeys();
      onExit();
    });

    root.querySelectorAll<HTMLButtonElement>('[data-audio="us"]').forEach((b) =>
      b.addEventListener('click', () => playCurrentAudio(false)),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-audio="slow"]').forEach((b) =>
      b.addEventListener('click', () => playCurrentAudio(true)),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-audio="uk"]').forEach((b) =>
      b.addEventListener('click', () => {
        void audioEngine.playWordUkDiff(item.id, item.headword, save.profile.speechRate || 1);
      }),
    );

    if (!session.answeredCurrent) {
      // Choice mode
      root.querySelectorAll<HTMLButtonElement>('[data-choice-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          submitBattleChoice(session, btn.dataset.choiceId || '', usedHint, save, bundle);
          if (session.lastResult?.correct) {
            audioEngine.playSfx(session.lastResult.purifiedMist ? 'purify' : 'attack');
            fxCanvas.burst(starter.accentColor, 26, 0.32);
          } else {
            remState = createRemediationState(true);
            audioEngine.playSfx('wrong');
            window.setTimeout(() => playCurrentAudio(false), 180);
          }
          draw(false);
        });
      });

      // Syllable tile mode
      root.querySelectorAll<HTMLButtonElement>('[data-syl-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          audioEngine.playSfx('click');
          assembledIndices.push(Number(btn.dataset.sylIdx));
          draw(false);
        });
      });
      root.querySelector('#btn-syl-undo')?.addEventListener('click', () => {
        assembledIndices.pop();
        draw(false);
      });
      root.querySelector('#btn-syl-clear')?.addEventListener('click', () => {
        assembledIndices = [];
        draw(false);
      });
      root.querySelector('#btn-switch-kbd')?.addEventListener('click', () => {
        forceKeyboardForSyllable = true;
        draw(false);
      });
      root.querySelector('#btn-syl-submit')?.addEventListener('click', () => {
        const assembled = assembledIndices.map((i) => prompt.syllableBlocks![i]).join('');
        submitBattleSpelling(session, assembled, usedHint, save, bundle);
        if (session.lastResult?.correct) {
          audioEngine.playSfx('attack');
          fxCanvas.burst(starter.accentColor, 26, 0.32);
        } else {
          remState = createRemediationState(true);
          audioEngine.playSfx('wrong');
          window.setTimeout(() => playCurrentAudio(false), 180);
        }
        draw(false);
      });

      // Manual keyboard spelling mode
      const spellInput = root.querySelector<HTMLInputElement>('#battle-spell-input');
      if (spellInput) {
        spellInput.focus();
      }
      root.querySelector('#btn-hint-letter')?.addEventListener('click', () => {
        revealCount = Math.min(revealMax, revealCount + 1);
        usedHint = true;
        draw(false);
      });
      root.querySelector('#btn-give-up')?.addEventListener('click', () => {
        submitBattleSpelling(session, '', true, save, bundle);
        remState = createRemediationState(true);
        audioEngine.playSfx('wrong');
        window.setTimeout(() => playCurrentAudio(false), 180);
        draw(false);
      });
      root.querySelector('#battle-spell-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = spellInput?.value || '';
        if (!val.trim()) return;
        submitBattleSpelling(session, val, usedHint, save, bundle);
        if (session.lastResult?.correct) {
          audioEngine.playSfx('attack');
          fxCanvas.burst(starter.accentColor, 26, 0.32);
        } else {
          remState = createRemediationState(true);
          audioEngine.playSfx('wrong');
          window.setTimeout(() => playCurrentAudio(false), 180);
        }
        draw(false);
      });
    } else {
      if (isWrong) {
        bindRemediationEvents({
          root,
          cardSelector: '.prompt-card',
          nextBtnSelector: '#btn-battle-next',
          nextReadyLabel,
          prefix: 'battle',
          state: remState,
          item,
          expectedTarget: remTarget.expectedTarget,
          acceptedForms: remTarget.acceptedForms,
          usUkVariants: bundle.usUkVariants,
          speechRate: save.profile.speechRate || 1,
        });
      }

      root.querySelector('#btn-battle-next')?.addEventListener('click', () => {
        if (!canAdvanceAfterRemediation(remState)) return;
        const hasMore = advanceBattleStep(session);
        resetPromptLocalState();
        if (!hasMore) {
          outcome = finalizeBattleSession(session, save);
        }
        draw(hasMore);
      });
    }

    // Bind keyboard shortcuts (1-4 for choice, R for audio replay, Enter/Space to Continue)
    cleanupKeys();
    keyHandler = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const typing = activeTag === 'input' || activeTag === 'textarea';
      if (typing) return;

      if (session.answeredCurrent) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!canAdvanceAfterRemediation(remState)) return;
          root.querySelector<HTMLButtonElement>('#btn-battle-next')?.click();
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          playCurrentAudio(false);
        }
        return;
      }

      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        playCurrentAudio(false);
        return;
      }

      if (!isSpellingMode && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        const btn = root.querySelectorAll<HTMLButtonElement>('[data-choice-id]')[idx];
        btn?.click();
      }
    };
    window.addEventListener('keydown', keyHandler);

    if (shouldAutoPlayAudio && save.profile.autoPlayAudio) {
      window.setTimeout(() => playCurrentAudio(false), 160);
    }
  };

  draw(true);
}
