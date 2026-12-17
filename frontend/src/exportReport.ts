import { dodCount } from './planning'
import type {
  BacklogArtifact,
  CanvasArtifact,
  ChangeSet,
  GoalsArtifact,
  IkrArtifact,
  Project,
  ProjectMetrics,
  ResearchArtifact,
  ResearchSource,
  SprintArtifact,
  UsmArtifact,
} from './api/types'
import { getStageReadiness } from './readiness'

export function buildProjectReportMarkdown(
  project: Project,
  sources: ResearchSource[] = [],
  changes: ChangeSet[] = [],
  metrics: ProjectMetrics | null = null,
): string {
  const lines: string[] = [
    `# Проект «${project.name}»`,
    '',
    '## Команда',
  ]

  if (project.members.length === 0) {
    lines.push('_Участники не указаны._')
  } else {
    for (const m of project.members) {
      lines.push(`- **${m.name}** — ${m.role || 'роль не указана'}`)
    }
  }

  lines.push('', '## Сводка готовности этапов PDLC')
  lines.push('| Этап | Статус по критериям | Пояснение |')
  lines.push('|---|---|---|')
  for (const s of project.stages) {
    const r = getStageReadiness(s.key, project.artifacts)
    const label =
      r.status === 'ready'
        ? 'Готов по критериям'
        : s.status === 'done'
          ? '⚠ Пропущен без полной готовности'
          : r.status === 'draft'
            ? 'Черновик'
            : 'Не начат'
    lines.push(`| ${s.title} | ${label} | ${r.reason} |`)
  }

  const ikr = project.artifacts.ikr as Partial<IkrArtifact> | undefined
  lines.push('', '## 1. Идея и ИКР')
  lines.push(`- **Проблема:** ${ikr?.problem || '_не заполнено_'}`)
  lines.push(`- **ИКР:** ${ikr?.ikr || '_не заполнено_'}`)
  lines.push(`- **Идея продукта:** ${ikr?.idea || '_не заполнено_'}`)

  const goals = (project.artifacts.goals as Partial<GoalsArtifact> | undefined)?.goals ?? []
  lines.push('', '## 2. Цели SMARTER')
  if (goals.length === 0) {
    lines.push('_Цели не сформулированы._')
  } else {
    goals.forEach((g, idx) => {
      const checks = Object.entries(g.assessment ?? {})
      const passed = checks.filter(([, c]) => c.status === 'pass' && c.evidence.trim()).length
      lines.push(`${idx + 1}. ${g.text} _(проверка ИИ: ${passed}/7)_`)
      if (g.comment) lines.push(`   - Замечания: ${g.comment}`)
    })
  }

  const canvas = project.artifacts.canvas as Partial<CanvasArtifact> | undefined
  lines.push('', '## 3. Canvas проекта')
  const canvasFields: [keyof CanvasArtifact, string][] = [
    ['audience', 'Аудитория'],
    ['problem', 'Проблема'],
    ['alternatives', 'Альтернативы'],
    ['value', 'Ценность'],
    ['solution', 'Решение'],
    ['metrics', 'Метрики'],
    ['risks', 'Риски и допущения'],
  ]
  for (const [key, label] of canvasFields) {
    lines.push(`- **${label}:** ${canvas?.[key] || '_не заполнено_'}`)
  }

  const research = project.artifacts.research as ResearchArtifact | undefined
  lines.push('', '## 4. Исследование потребностей')
  lines.push(`- **Респонденты:** ${research?.respondents || '_не определены_'}`)
  if (research?.method) lines.push('- Метод: ' + research.method)
  if (research?.deadline) lines.push('- Срок: ' + research.deadline)
  if (research?.owner) lines.push('- Ответственный: ' + research.owner)
  if (research?.decision_rule) lines.push('- Правило решения: ' + research.decision_rule)
  if (research?.persona?.name || research?.persona?.description) {
    lines.push(
      `- **Учебный респондент (Persona):** ${research.persona.name}${research.persona.description ? ` — ${research.persona.description}` : ''}`,
    )
  }
  if (research?.hypotheses?.length) {
    lines.push('', '### Гипотезы')
    for (const h of research.hypotheses) {
      lines.push(`- [${h.status}] ${h.text}`)
    }
  }
  if (research?.questions?.length) {
    lines.push('', '### Вопросы интервью')
    for (const q of research.questions) {
      lines.push(`- ${q.text}${q.issue ? ` _(замечание: ${q.issue})_` : ''}`)
    }
  }
  if (research?.insights?.length) {
    lines.push('', '### Наблюдения и выводы')
    for (const ins of research.insights) {
      lines.push(`- **${ins.text}**`)
      if (ins.quote) lines.push(`  > «${ins.quote}» — Источник №${ins.source_id ?? '?'}: ${ins.source}`)
      if (ins.canvas_change) lines.push(`  - Предлагаемое изменение: ${ins.canvas_change}`)
    }
  }
  if (sources.length) {
    lines.push('', '### Добавленные источники')
    for (const s of sources) {
      lines.push(`- №${s.id} **${s.title}** (${s.kind === 'real' ? 'реальное интервью' : 'симуляция'})`)
    }
  }

  const usm = project.artifacts.usm as Partial<UsmArtifact> | undefined
  lines.push('', `## 5. User Story Map (MVP: Релиз ≤ ${usm?.mvp_release ?? 1})`)
  if (!usm?.activities?.length) {
    lines.push('_Карта историй не составлена._')
  } else {
    for (const a of usm.activities) {
      lines.push(`### ${a.id}: ${a.title}`)
      for (const step of a.steps) {
        lines.push(`- **${step.id}: ${step.title}**`)
        for (const st of step.stories) {
          const tag = st.release <= (usm.mvp_release ?? 1) ? `Релиз ${st.release} · MVP` : `Релиз ${st.release}`
          lines.push(`  - \`${st.id}\` [${tag}] ${st.title}`)
        }
      }
    }
  }

  const backlog = (project.artifacts.backlog as Partial<BacklogArtifact> | undefined)?.items ?? []
  lines.push('', '## 6. Бэклог продукта')
  if (backlog.length === 0) {
    lines.push('_Бэклог пуст._')
  } else {
    lines.push('| ID | Задача | Приоритет | Исполнитель | Владелец | Статус | USM |')
    lines.push('|---|---|---|---|---|---|---|')
    for (const item of backlog) {
      const exec = item.executor === 'agent' ? 'ИИ-агент' : 'Человек'
      lines.push(
        `| ${item.id} | ${item.title.replace(/\|/g, '/')} | ${item.priority} | ${exec} | ${item.assignee || '—'} | ${item.status} | ${item.story_id || '—'} |`,
      )
    }
  }

  for (const item of backlog) {
    if (item.executor !== 'agent' && !item.user_story && !item.acceptance_criteria?.length && !item.dependencies?.length) continue
    lines.push('', '### ' + item.id + ' · ' + item.title, '')
    if (item.user_story) lines.push(item.user_story, '')
    if (item.acceptance_criteria?.length) lines.push('Критерии приёмки', '', ...item.acceptance_criteria.map((c) => '- ' + c))
    if (item.dependencies?.length) lines.push('- Зависимости: ' + item.dependencies.join(', '))
    if (item.executor === 'agent') lines.push('- DoD: ' + dodCount(item) + '/4')
  }

  const sprint = project.artifacts.sprint as Partial<SprintArtifact> | undefined
  lines.push('', '## 7. Текущий спринт')
  lines.push(`- **Цель спринта:** ${sprint?.goal || '_не задана_'}`)
  if (sprint?.start_date || sprint?.end_date) lines.push('- Даты: ' + (sprint.start_date || '…') + ' — ' + (sprint.end_date || '…'))
  if (sprint?.capacity_hours != null) lines.push('- Ёмкость: ' + sprint.capacity_hours + ' ч')
  if (sprint?.capacity_notes) lines.push('- Ограничения: ' + sprint.capacity_notes)
  const byId = new Map(backlog.map((i) => [i.id, i]))
  const sprintItems = (sprint?.item_ids ?? []).map((id) => byId.get(id)).filter(Boolean)
  if (sprintItems.length === 0) {
    lines.push('- _Задачи в спринт не выбраны._')
  } else {
    for (const item of sprintItems) {
      if (!item) continue
      lines.push(
        `- \`${item.id}\` [${item.status}] ${item.title} (${item.executor === 'agent' ? 'ИИ-агент' : 'Человек'}${item.assignee ? `, владелец: ${item.assignee}` : ''})`,
      )
    }
  }

  const appliedChanges = changes.filter((c) => c.status === 'applied')
  if (appliedChanges.length > 0) {
    lines.push('', '## 8. Принятые пересмотры проекта (по интервью)')
    for (const ch of appliedChanges) {
      lines.push(`- **Пакет №${ch.id}:** ${ch.summary}`)
      for (const item of ch.changes) {
        const cites = item.citations.map((c) => `«${c.quote}» (источник №${c.source_id})`).join('; ')
        lines.push(`  - \`${item.artifact_type}\`: ${item.reason}${cites ? ` — ${cites}` : ''}`)
      }
    }
  }

  if (metrics && (metrics.velocity.sprints.length > 0 || metrics.retro_actions.items.length > 0)) {
    lines.push('', '## 9. История спринтов и улучшения Retro')
    if (metrics.velocity.sprints.length > 0) {
      lines.push('', '### Архив спринтов (Velocity)')
      lines.push('| Спринт | Цель | Выполнено задач | Человек / ИИ-агент | Оценка Done |')
      lines.push('|---|---|---|---|---|')
      for (const s of metrics.velocity.sprints) {
        const unit = s.estimate_unit ? ` ${s.estimate_unit}` : ''
        const est =
          s.planned_estimate !== null
            ? `${s.completed_estimate ?? 0}/${s.planned_estimate}${unit}`
            : '—'
        lines.push(
          `| №${s.number} | ${(s.goal || '—').replace(/\|/g, '/')} | ${s.completed_count}/${s.planned_count} | ${s.human_completed} / ${s.agent_completed} | ${est} |`,
        )
      }
      lines.push('', `_${metrics.velocity.note}_`)
    }
    if (metrics.retro_actions.items.length > 0) {
      lines.push('', '### Улучшения процесса (Retro Action Items)')
      for (const a of metrics.retro_actions.items) {
        const meta = [a.owner, a.due_date ? `до ${a.due_date}` : '', a.effect_signal ? `признак: ${a.effect_signal}` : '']
          .filter(Boolean)
          .join(' · ')
        lines.push(`- [${a.status}] (Спринт ${a.sprint_number}) **${a.action}**${meta ? ` — ${meta}` : ''}`)
        if (a.outcome_note) lines.push(`  - Итог проверки: ${a.outcome_note}`)
      }
    }
  }

  return lines.join('\n') + '\n'
}

export function downloadProjectReport(
  project: Project,
  sources: ResearchSource[] = [],
  changes: ChangeSet[] = [],
  metrics: ProjectMetrics | null = null,
): void {
  const md = buildProjectReportMarkdown(project, sources, changes, metrics)
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `project-${project.id}-pdlc-report.md`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
