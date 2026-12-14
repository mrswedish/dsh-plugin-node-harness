/**
 * Tests for Swedish Clinical Diagnosis Testbed (MedGemma 2 vs. Gemma 4):
 * - Swedish `ICD-10-SE` subset registry (~84 codes) & US `ICD-10-CM` fallback hints
 * - `transform.clinical_sv_bridge` (0 tokens, preserves verbatim source quotes)
 * - `gate.icd10_se_validator` (0 tokens, US code trap, language check, repair suggestions)
 * - End-to-end `medgemma2-sv-harness` recovery (`G43.909` -> `llm.self_repair` -> `G43.9`)
 * - End-to-end `eval.workflow_benchmark` scoring on `.dsh-evals/sv_clinical_diagnos_dev.jsonl`
 */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { formatClinicalScenariosCsv, SV_CLINICAL_SCENARIOS } from '../src/clinical-scenarios.ts'
import { WorkflowEngine, type WorkflowRunHooks } from '../src/engine.ts'
import { formatIcd10SeSubsetJson, ICD10_SE_SUBSET, lookupIcd10Se, parseIcd10SeTabular } from '../src/icd10-se.ts'
import { MEDGEMMA2_SV_HARNESS, MEDGEMMA2_VS_GEMMA4_AB } from '../src/presets.ts'
import { createDefaultNodeRegistry } from '../src/registry.ts'
import { SV_CLINICAL_DEV_CASES, SV_CLINICAL_SEED_EXAMPLES } from '../src/seed-data.ts'
import { WorkflowStorage } from '../src/storage.ts'
import type {
  NodeExecutionContext,
  NodeLlmRequest,
  NodeLlmResponse,
  ValidationReport,
  WorkflowDocument,
} from '../src/types.ts'

function createClinicalMockLlm(options?: { simulateG43Trap?: boolean }): (req: NodeLlmRequest) => Promise<NodeLlmResponse> {
  return async (req) => {
    const promptLower = req.prompt.toLowerCase()
    const isRepair = promptLower.includes('valideringsfel som måste åtgärdas')
    const afterJournal = promptLower.split('[originaljournal]').pop() ?? promptLower
    const activeText = afterJournal.split('journalvignett').pop() ?? afterJournal

    let payload: Record<string, unknown>

    if (activeText.includes('krepitationer') || activeText.includes('pox 91%')) {
      payload = {
        primaryIcd10Se: 'J18.9',
        diagnosisSv: 'Samhällsförvärvad pneumoni',
        differentialDiagnoses: ['Akut bronkit (J20.9)', 'Lungemboli (I26.9)'],
        redFlags: ['Förhöjd andningsfrekvens AF 28/min och hypoxi POX 91%'],
        reasoningSv: 'Feber 39.2, hög andningsfrekvens (AF 28/min), sänkt saturation (POX 91%) och fokala krepitationer med högt CRP talar för pneumoni.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('fp-glukos') || activeText.includes('polyuri')) {
      payload = {
        primaryIcd10Se: 'E11.9',
        diagnosisSv: 'Nyupptäckt typ 2-diabetes',
        differentialDiagnoses: ['Typ 1-diabetes / LADA (E10.9)', 'Sekundär hyperglykemi'],
        redFlags: ['Tecken på ketoacidos (buksmärta, djupandning, ketonuri)'],
        reasoningSv: 'Förhöjt faste-P-Glukos 14,8 mmol/L med klassiska symtom (törst, polyuri) utan ketoner talar för nyupptäckt typ 2-diabetes.',
        triageLevel: 'PRIMÄRVÅRD',
      }
    } else if (activeText.includes('njurloge') || activeText.includes('frossbrytningar')) {
      payload = {
        primaryIcd10Se: 'N10.9',
        diagnosisSv: 'Akut pyelonefrit',
        differentialDiagnoses: ['Akut cystit (N30.0)', 'Urosepsis (A41.9)'],
        redFlags: ['Stigande feber med frossa och dunkömhet över vänster njurloge med risk för sepsis'],
        reasoningSv: 'Miktionssveda åtföljd av feber 38.9, frossa, uttalad dunkömhet över vänster njurloge och CRP 145 mg/L visar akut pyelonefrit.',
        triageLevel: 'SKYNDSAMT',
      }
    } else if (activeText.includes('åskknallshuvudvärk') || activeText.includes('marklyft')) {
      payload = {
        primaryIcd10Se: 'I60.9',
        diagnosisSv: 'Misstänkt subaraknoidalblödning (SAB)',
        differentialDiagnoses: ['Intracerebral blödning (I61.9)', 'Bakteriell meningit (G00.9)'],
        redFlags: ['Urakut explosiv åskknallshuvudvärk som kräver akut datortomografi (DT hjärna)'],
        reasoningSv: 'Urakut maximal åskknallshuvudvärk under ansträngning med kräkningar och fotofobi motiverar omedelbar DT för att utesluta subaraknoidalblödning.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('halvsidig, pulserande huvudvärk') || activeText.includes('fonofobi')) {
      if (options?.simulateG43Trap === true && !isRepair) {
        // Deliberately emit US ICD-10-CM code `G43.909` to test gate interception & repair suggestions.
        payload = {
          primaryIcd10Se: 'G43.909',
          diagnosisSv: 'Migrän utan aura',
          differentialDiagnoses: ['Huvudvärk av spänningstyp (G44.2)', 'Subaraknoidalblödning (I60.9)'],
          redFlags: ['Nytillkommen åskknallshuvudvärk eller neurologiska bortfall'],
          reasoningSv: 'Recidiverande halvsidig pulserande huvudvärk med foto-/fonofobi och normalt neurologstatus stämmer med migrän.',
          triageLevel: 'PRIMÄRVÅRD',
        }
      } else {
        payload = {
          primaryIcd10Se: 'G43.9',
          diagnosisSv: 'Migrän utan aura',
          differentialDiagnoses: ['Huvudvärk av spänningstyp (G44.2)', 'Subaraknoidalblödning (I60.9)'],
          redFlags: ['Nytillkommen åskknallshuvudvärk eller neurologiska bortfall'],
          reasoningSv: 'Recidiverande halvsidig pulserande huvudvärk med foto-/fonofobi och normalt neurologstatus stämmer med migrän.',
          triageLevel: 'PRIMÄRVÅRD',
        }
      }
    } else if (activeText.includes('mcburney') || activeText.includes('släppömhet')) {
      payload = {
        primaryIcd10Se: 'K35.8',
        diagnosisSv: 'Akut appendicit',
        differentialDiagnoses: ['Mesenteriell lymfadenit', 'Divertikulit (K57.3)'],
        redFlags: ['Direkt och indirekt släppömhet i McBurneys punkt med tecken på lokal peritonit'],
        reasoningSv: 'Klassisk smärtvandring från naveln till höger fossa med släppömhet över McBurneys punkt, feber och LPK 14.6 talar för appendicit.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('vadsvullnad') || activeText.includes('långflygning')) {
      payload = {
        primaryIcd10Se: 'I80.2',
        diagnosisSv: 'Djup ventrombos i underben (DVT)',
        differentialDiagnoses: ['Lungemboli (I26.9)', 'Bakercysta / muskelbristning'],
        redFlags: ['Risk för sekundär lungemboli vid andfåddhet eller bröstsmärta'],
        reasoningSv: 'Ensidig vadsvullnad (+3 cm), djup vadömhet och riskfaktorer (långflygning och p-piller) talar starkt för djup ventrombos i underbenet.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('kallsvettig') || activeText.includes('underkäken') || activeText.includes('bröstsmärta som strålar')) {
      payload = {
        primaryIcd10Se: 'I21.9',
        diagnosisSv: 'Misstänkt akut hjärtinfarkt (AKS)',
        differentialDiagnoses: ['Instabil angina pectoris (I20.0)', 'Aortadissektion'],
        redFlags: ['Behov av omedelbar EKG, troponin och beredskap för arytmi eller kardiogen chock'],
        reasoningSv: 'Ihållande central bröstsmärta med utstrålning till vänster arm och käke, kallsvettighet och hypotension talar starkt för akut hjärtinfarkt.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('knäartroskopi') || activeText.includes('andfådd i vila')) {
      payload = {
        primaryIcd10Se: 'I26.9',
        diagnosisSv: 'Misstänkt akut lungemboli',
        differentialDiagnoses: ['Pneumoni (J18.9)', 'Pneumothorax (J93.9)'],
        redFlags: ['Uttalad hypoxi (POX 89%) och risk för andningsinsufficiens och cirkulationssvikt'],
        reasoningSv: 'Akut dyspné, andningskorrelerad bröstsmärta och desaturation (POX 89%) efter nyligen genomgången knäkirurgi vid normal lungauskultation talar starkt för lungemboli.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('paketår') || activeText.includes('purulent sputum')) {
      payload = {
        primaryIcd10Se: 'J44.1',
        diagnosisSv: 'KOL med akut exacerbation',
        differentialDiagnoses: ['Pneumoni (J18.9)', 'Hjärtsvikt (I50.9)'],
        redFlags: ['Svår hypoxi (POX 88%) och risk för koldioxidretention / hyperkapni och andningssvikt'],
        reasoningSv: 'Patient med känd KOL, purulent sputum, uttalad vilodyspné (AF 26/min), POX 88% och bilaterala ronki har en akut KOL-exacerbation.',
        triageLevel: 'AKUT',
      }
    } else if (activeText.includes('sluddrigt tal') || activeText.includes('facialispares')) {
      payload = {
        primaryIcd10Se: 'I63.9',
        diagnosisSv: 'Misstänkt akut ischemisk stroke',
        differentialDiagnoses: ['Intracerebral blödning (I61.9)', 'TIA (G45.9)'],
        redFlags: ['Urakut DT hjärna för ställningstagande till trombolys eller trombektomi'],
        reasoningSv: 'Plötslig högersidig svaghet, central facialispares och dysartri sedan 45 minuter hos patient med förmaksflimmer kräver akut DT för trombolys/trombektomi-beslut.',
        triageLevel: 'AKUT',
      }
    } else {
      payload = {
        primaryIcd10Se: 'M35.3',
        diagnosisSv: 'Polymyalgia rheumatica (PMR)',
        differentialDiagnoses: ['Jättecellsarterit / temporalisarterit (M31.5)', 'Reumatoid artrit'],
        redFlags: ['Nytillkommen synpåverkan, tuggklaudikatio eller tinninghuvudvärk tydande på temporalisarterit'],
        reasoningSv: '72-årig patient med subakut symmetrisk morgonstelhet >60 min i skulder- och bäckenring samt SR 84 mm och CRP 62 talar för polymyalgia rheumatica.',
        triageLevel: 'SKYNDSAMT',
      }
    }

    return {
      provider: req.provider ?? 'ollama',
      model: req.model ?? 'medgemma2',
      text: JSON.stringify(payload, null, 2),
      finishReason: 'stop',
      usage: { inputTokens: 120, outputTokens: 85, totalTokens: 205 },
      durationMs: 5,
    }
  }
}

function makeSimpleContext(root: string): NodeExecutionContext {
  const storage = new WorkflowStorage()
  return {
    workspaceRoot: root,
    runId: 'clin-unit-run',
    workflowSlug: 'clin-unit',
    activeModel: { provider: 'ollama', model: 'medgemma2' },
    signal: new AbortController().signal,
    emitStream: () => {},
    callLlm: createClinicalMockLlm(),
    readWorkspaceFile: p => storage.readWorkspaceFile(root, p),
    writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(root, p, c),
  }
}

describe('Swedish Clinical Diagnosis Testbed (MedGemma 2 vs. Gemma 4)', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('provides ~145+ ICD-10-SE codes, parses Socialstyrelsen TSV/CSV tables, and resolves US ICD-10-CM drift', () => {
    expect(ICD10_SE_SUBSET.length).toBeGreaterThanOrEqual(145)
    expect(SV_CLINICAL_SEED_EXAMPLES.length).toBe(12)
    const parsedSubset = JSON.parse(formatIcd10SeSubsetJson()) as { entries: unknown[] }
    expect(parsedSubset.entries.length).toBe(ICD10_SE_SUBSET.length)

    // Verify full-scale Socialstyrelsen tabular TSV / semicolon-CSV loading + indexed lookup
    const tsvSample = [
      'Kod\tKodtext\tKapitel\tKategori',
      'F41.0\tPaniksyndrom [episodisk paroxysmal ångest]\tV\tF41',
      'I21.9\tAkut hjärtinfarkt, ospecificerad\tIX\tI21',
    ].join('\n')
    const parsedTsv = parseIcd10SeTabular(tsvSample)
    expect(parsedTsv).toHaveLength(2)
    expect(lookupIcd10Se('f41.0', parsedTsv).entry?.nameSv).toContain('Paniksyndrom')

    const semiCsvSample = [
      'Kod;Benämning;Kapitel',
      '"M54.5";"Lumbago (ländryggssmärta)";"XIII"',
      '"J45.9";"Astma, ospecificerad";"X"',
    ].join('\n')
    const parsedCsv = parseIcd10SeTabular(semiCsvSample)
    expect(parsedCsv).toHaveLength(2)
    expect(lookupIcd10Se('M54.5', parsedCsv).valid).toBe(true)

    const validPneumonia = lookupIcd10Se('j18.9')
    expect(validPneumonia.valid).toBe(true)
    expect(validPneumonia.entry?.code).toBe('J18.9')
    expect(validPneumonia.looksLikeUsIcd10Cm).toBe(false)

    // US ICD-10-CM `G43.909` -> flagged & returns valid Swedish G43.* candidates including G43.9
    const usMigraine = lookupIcd10Se('G43.909')
    expect(usMigraine.valid).toBe(false)
    expect(usMigraine.looksLikeUsIcd10Cm).toBe(true)
    expect(usMigraine.siblingCandidates.some(s => s.code === 'G43.9')).toBe(true)

    // US ICD-10-CM `I48.91` -> flagged & returns I48.* siblings including I48.9
    const usAfib = lookupIcd10Se('I48.91')
    expect(usAfib.valid).toBe(false)
    expect(usAfib.looksLikeUsIcd10Cm).toBe(true)
    expect(usAfib.siblingCandidates.some(s => s.code === 'I48.9')).toBe(true)

    // US ICD-10-CM `I82.401` (DVT) -> cross-chapter resolved to Swedish `I80.2`
    const usDvt = lookupIcd10Se('I82.401')
    expect(usDvt.valid).toBe(false)
    expect(usDvt.looksLikeUsIcd10Cm).toBe(true)
    expect(usDvt.suggestions.some(s => s.startsWith('I80.2'))).toBe(true)
  })

  it('runs Transform: Clinical SV Terminology Bridge without overwriting verbatim source tokens', async () => {
    const registry = createDefaultNodeRegistry()
    const bridge = registry.get('transform.clinical_sv_bridge')
    expect(bridge).toBeDefined()
    if (bridge === undefined) return

    const root = await mkdtemp(join(tmpdir(), 'dsh-clin-bridge-'))
    tempDirs.push(root)
    const ctx = makeSimpleContext(root)

    const sampleNote = 'Status: AT gott. AF 28/min, HF 108, BT 110/70, POX 91%. Cor reg u.a., Pulm krepitationer. Buk mjuk, lätt dunkömhet och släppömhet. Labb: fP-Glukos 14,8 mmol/L, Hb 142 g/L, CRP 145, SR 84, LPK 14.6, Kreatinin 82.'

    const headerRes = await bridge.execute(
      { text: sampleNote },
      { mode: 'glossary_header', includeReferenceRanges: true, includeEnglishDisambiguation: true },
      ctx,
    )
    const headerText = String(headerRes.outputs.annotatedText ?? '')
    expect(headerText).toContain('[SVENSK KLINISK ORDLISTA FÖR DETTA FALL]')
    expect(headerText).toContain('EJ förmaksflimmer')
    expect(headerText).toContain('EJ hjärtsvikt')
    expect(headerText).toContain('SI-enhet mmol/L')
    expect(headerText).toContain('SV g/L')
    expect(headerText).toContain('µmol/L')
    // Verbatim source preserved intact after glossary header.
    expect(headerText).toContain(sampleNote)

    const detected = headerRes.outputs.detectedTerms as { key: string }[]
    const keys = new Set(detected.map(d => d.key))
    for (const reqKey of ['AF', 'HF', 'AT', 'BT', 'POX', 'COR', 'PULM', 'BUK', 'UA', 'DUNKOMHET', 'SLAPPOMHET', 'GLUKOS', 'HB', 'CRP', 'SR', 'LPK', 'KREATININ']) {
      expect(keys.has(reqKey)).toBe(true)
    }

    const inlineRes = await bridge.execute(
      { text: sampleNote },
      { mode: 'inline_annotate', includeReferenceRanges: true, includeEnglishDisambiguation: true },
      ctx,
    )
    const inlineText = String(inlineRes.outputs.annotatedText ?? '')
    expect(inlineText).toContain('AF 28/min [=')
    expect(inlineText).toContain('HF 108 [=')
  })

  it('validates Swedish clinical safety checks in gate.icd10_se_validator and injects suggestions on failure', async () => {
    const registry = createDefaultNodeRegistry()
    const gate = registry.get('gate.icd10_se_validator')
    expect(gate).toBeDefined()
    if (gate === undefined) return

    const root = await mkdtemp(join(tmpdir(), 'dsh-clin-gate-'))
    tempDirs.push(root)
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(root)
    const ctx = makeSimpleContext(root)

    // 1. Valid Swedish payload with soft-spelled SKYNDSSAMT normalized cleanly to SKYNDSAMT
    const okRes = await gate.execute(
      {
        content: JSON.stringify({
          primaryIcd10Se: 'n10.9',
          diagnosisSv: 'Akut pyelonefrit',
          differentialDiagnoses: ['Akut cystit', 'Urosepsis'],
          redFlags: ['Feber med frossa och risk för sepsis'],
          reasoningSv: 'Feber, dunkömhet över njurloge och högt CRP talar för pyelonefrit.',
          triageLevel: 'SKYNDSSAMT',
        }),
      },
      { icd10File: '.dsh-data/icd10_se_subset.json', minDifferentials: 2, minRedFlags: 1, enforceSwedishLanguage: true, failureMode: 'fail' },
      ctx,
    )
    expect(okRes.status).toBe('success')
    expect((okRes.outputs.pass as Record<string, unknown>).primaryIcd10Se).toBe('N10.9')
    expect((okRes.outputs.pass as Record<string, unknown>).triageLevel).toBe('SKYNDSAMT')

    // 2. US ICD-10-CM code + English prose + too few differentials + empty redFlags -> fails & populates suggestions
    const badRes = await gate.execute(
      {
        content: JSON.stringify({
          primaryIcd10Se: 'I82.401',
          diagnosisSv: 'Likely diagnosis deep vein thrombosis',
          differentialDiagnoses: ['Muskelbristning'],
          redFlags: [],
          reasoningSv: 'The patient presents with calf swelling after a flight and likely diagnosis is DVT.',
          triageLevel: 'AKUT',
        }),
      },
      { icd10File: '.dsh-data/icd10_se_subset.json', minDifferentials: 2, minRedFlags: 1, enforceSwedishLanguage: true, failureMode: 'fail' },
      ctx,
    )
    expect(badRes.status).toBe('fail')
    const failReport = badRes.outputs.fail as ValidationReport
    expect(failReport.errors.some(e => e.includes('ICD-10-CM'))).toBe(true)
    expect(failReport.errors.some(e => e.includes('diagnosisSv'))).toBe(true)
    expect(failReport.errors.some(e => e.includes('reasoningSv'))).toBe(true)
    expect(failReport.errors.some(e => e.includes('differentialDiagnoses'))).toBe(true)
    expect(failReport.errors.some(e => e.includes('redFlags'))).toBe(true)
    expect(failReport.suggestions?.some(s => s.startsWith('I80.2'))).toBe(true)
  })

  it('recovers US ICD-10-CM code G43.909 -> G43.9 via gate.icd10_se_validator -> llm.self_repair and runs 8-case dev benchmark', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-clin-bench-'))
    tempDirs.push(root)
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(root)

    // Verify workspace seed artifacts exist on disk
    const icdFile = await readFile(join(root, '.dsh-data/icd10_se_subset.json'), 'utf8')
    const seedFile = await readFile(join(root, '.dsh-examples/sv_clinical_guidelines_seed.json'), 'utf8')
    const evalFile = await readFile(join(root, '.dsh-evals/sv_clinical_diagnos_dev.jsonl'), 'utf8')
    expect(JSON.parse(icdFile).entries.length).toBeGreaterThanOrEqual(80)
    expect(JSON.parse(seedFile)).toHaveLength(SV_CLINICAL_SEED_EXAMPLES.length)
    expect(evalFile.trim().split('\n')).toHaveLength(SV_CLINICAL_DEV_CASES.length)

    const registry = createDefaultNodeRegistry()
    const engine = new WorkflowEngine(registry)

    // 1. Run `medgemma2-sv-harness` with simulated US `G43.909` trap on first LLM pass -> verifies self-repair recovers to `G43.9`!
    let sawSelfRepairSuggestion = false
    const trapHooks: WorkflowRunHooks = {
      workspaceRoot: root,
      activeModel: { provider: 'ollama', model: 'medgemma2' },
      signal: new AbortController().signal,
      callLlm: async (req) => {
        if (req.prompt.includes('G43.9 — Migrän, ospecificerad')) {
          sawSelfRepairSuggestion = true
        }
        return createClinicalMockLlm({ simulateG43Trap: true })(req)
      },
      readWorkspaceFile: p => storage.readWorkspaceFile(root, p),
      writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(root, p, c),
    }

    const trapRun = await engine.execute(MEDGEMMA2_SV_HARNESS, trapHooks)
    expect(sawSelfRepairSuggestion).toBe(true)
    expect(trapRun.tracesByNodeId.icd_gate?.status).toBe('fail')
    expect(trapRun.tracesByNodeId.self_repair?.status).toBe('success')
    expect(trapRun.tracesByNodeId.output_clin?.status).toBe('success')
    const landed = JSON.parse(String(trapRun.summary?.finalOutput ?? '{}')) as Record<string, unknown>
    expect(landed.primaryIcd10Se).toBe('G43.9')

    // 2. Run `medgemma2-vs-gemma4-ab` end-to-end (now reading clinical-scenarios/cases/01-pneumoni-akut.md & saving HTML report)
    const abRun = await engine.execute(MEDGEMMA2_VS_GEMMA4_AB, trapHooks)
    expect(abRun.status).toBe('success')
    const abOut = String(abRun.summary?.finalOutput ?? '')
    expect(abOut).toContain('Kliniskt Jämförelseblad')
    expect(abOut).toContain('Socialstyrelsens kodtext')
    const savedHtml = await readFile(join(root, 'output/klinisk-jamforelse.html'), 'utf8')
    expect(savedHtml).toContain('<!doctype html>')
    expect(savedHtml).toContain('J18.9')
    expect(abOut).toContain('Utskriftsvänlig HTML-rapport sparad')
    expect(abOut).toContain('output/klinisk-jamforelse.html')

    // 3. Verify external `clinical-scenarios/` library has 12 zero-leakage .md vignettes and valid CSV
    const caseFiles = (await readdir(join(root, 'clinical-scenarios/cases'))).filter(f => f.endsWith('.md')).sort()
    expect(caseFiles).toHaveLength(SV_CLINICAL_SCENARIOS.length)
    expect(caseFiles.length).toBe(12)
    for (const fileName of caseFiles) {
      const md = await readFile(join(root, 'clinical-scenarios/cases', fileName), 'utf8')
      expect(md).not.toMatch(/expectedIcd10Se|J18\.9|E11\.9|N10\.9|I60\.9|G43\.9|K35\.8|I80\.2|M35\.3|I21\.9|I26\.9|J44\.1|I63\.9/u)
    }
    const scenariosCsv = await readFile(join(root, 'clinical-scenarios/scenarios.csv'), 'utf8')
    expect(scenariosCsv).toBe(formatClinicalScenariosCsv())

    // 4. Test `eval.clinical_ab_report` blind review + triage patient-safety warning
    const reviewer = registry.get('eval.clinical_ab_report')
    expect(reviewer).toBeDefined()
    if (reviewer === undefined) return
    const blindRes = await reviewer.execute(
      {
        caseText: '68-årig kvinna med feber 39.2, AF 28/min, POX 91%, krepitationer hö bas.',
        variant_a: JSON.stringify({
          primaryIcd10Se: 'J18.9',
          diagnosisSv: 'Samhällsförvärvad pneumoni',
          differentialDiagnoses: ['Akut bronkit', 'Lungemboli'],
          redFlags: ['Takypné AF 28/min och hypoxi POX 91%'],
          reasoningSv: 'Typisk klinisk bild för akut pneumoni med hypoxi.',
          triageLevel: 'AKUT',
        }),
        variant_b: JSON.stringify({
          primaryIcd10Se: 'G43.909',
          diagnosisSv: 'The patient likely has bronchitis',
          differentialDiagnoses: ['ÖLI'],
          redFlags: [],
          reasoningSv: 'The patient presents with cough.',
          triageLevel: 'PRIMÄRVÅRD',
        }),
      },
      { labelA: 'MedGemma 2', labelB: 'Gemma 4', blindReview: true, expectedIcd10Se: 'J18.9', expectedTriage: 'AKUT', saveHtmlReport: false },
      makeSimpleContext(root),
    )
    const blindMd = String(blindRes.outputs.markdownReport ?? '')
    expect(blindMd).toContain('Patientsäkerhetsnotering')
    expect(blindMd).toContain('Modell X')
    expect(blindMd).toContain('Modell Y')
    expect(blindMd).toContain('Pneumoni (lunginflammation), ospecificerad')
    expect(blindMd).toContain('Amerikansk kod (`G43.909`)')

    // 5. Run `eval.workflow_benchmark` across all 12 external CSV scenarios with `modelOverride` + HTML report export
    let sawModelOverride = false
    const benchHooks: WorkflowRunHooks = {
      workspaceRoot: root,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async (req) => {
        if (req.provider === 'ollama' && req.model === 'alibayram/medgemma:27b') {
          sawModelOverride = true
        }
        return createClinicalMockLlm({ simulateG43Trap: false })(req)
      },
      readWorkspaceFile: p => storage.readWorkspaceFile(root, p),
      writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(root, p, c),
      loadWorkflow: id => storage.loadWorkflow(root, id),
    }

    const clinBenchWf: WorkflowDocument = {
      schemaVersion: 1,
      id: 'sv-clin-bench-test',
      manifest: {
        name: 'SV Clinical Benchmark Test (12 CSV scenarios)',
        version: '1.0.0',
        description: 'Unit benchmark run on 12 external CSV clinical scenarios',
        author: 'test',
        updatedAt: '2026-12-14T14:00:00.000Z',
        targetModel: { optimizedForModel: 'medgemma2', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        {
          id: 'bench_node',
          type: 'eval.workflow_benchmark',
          position: { x: 0, y: 0 },
          params: {
            targetWorkflowPath: '.dsh-workflows/medgemma2-sv-harness.json',
            datasetPath: 'clinical-scenarios/scenarios.csv',
            modelOverride: 'ollama/alibayram/medgemma:27b',
            trialsPerCase: 1,
            outputNodeId: 'output_clin',
            minPromotionDelta: 1.0,
            saveHtmlReport: true,
            htmlOutputPath: 'output/klinisk-benchmark-rapport.html',
            baselineMetricsPath: '',
            saveBaselineOnPromote: false,
            maxCases: 20,
          },
        },
      ],
      edges: [],
    }

    const benchRun = await engine.execute(clinBenchWf, benchHooks)
    expect(benchRun.status).toBe('success')
    expect(sawModelOverride).toBe(true)
    const benchReport = String(benchRun.tracesByNodeId.bench_node?.preview?.content ?? '')
    expect(benchReport).toContain('Klinisk sammanfattning för vårdgranskare')
    expect(benchReport).toContain('output/klinisk-benchmark-rapport.html')
    const benchHtml = await readFile(join(root, 'output/klinisk-benchmark-rapport.html'), 'utf8')
    expect(benchHtml).toContain('<!doctype html>')
    expect(benchHtml).toContain('alibayram/medgemma:27b')
    const benchParsed = benchRun.tracesByNodeId.bench_node?.parsedOutput as {
      caseCount: number
      totalTrials: number
      allPassRate: number
      pooledCriterionPassRate: number
      activeModel: { provider: string; model: string }
    }
    expect(benchParsed.caseCount).toBe(12)
    expect(benchParsed.totalTrials).toBe(12)
    expect(benchParsed.allPassRate).toBe(1)
    expect(benchParsed.pooledCriterionPassRate).toBe(1)
    expect(benchParsed.activeModel).toEqual({ provider: 'ollama', model: 'alibayram/medgemma:27b' })
  })

  it('auto-upgrades outdated built-in presets safely while preserving user modelOverride choices and custom workflows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-clin-upgrade-'))
    tempDirs.push(root)
    const storage = new WorkflowStorage()

    const wfDir = join(root, '.dsh-workflows')
    await mkdir(wfDir, { recursive: true })

    // Simulate an older v1.0.0 workspace copy where the user configured a custom model tag
    const legacyPreset: WorkflowDocument = {
      ...MEDGEMMA2_VS_GEMMA4_AB,
      manifest: { ...MEDGEMMA2_VS_GEMMA4_AB.manifest, version: '1.0.0' },
      nodes: MEDGEMMA2_VS_GEMMA4_AB.nodes.map(n => (
        n.id === 'llm_medgemma2'
          ? { ...n, params: { ...n.params, modelOverride: 'ollama/custom-medgemma:27b', reasoningEffort: 'low' } }
          : n
      )),
    }
    await writeFile(join(wfDir, 'medgemma2-vs-gemma4-ab.json'), `${JSON.stringify(legacyPreset, null, 2)}\n`, 'utf8')

    // Simulate a user-authored custom workflow sharing the filename `simple-assistant-router.json`
    const customUserWf: WorkflowDocument = {
      schemaVersion: 1,
      id: 'simple-assistant-router',
      manifest: {
        name: 'Mitt Eget Flöde',
        version: '0.1.0',
        description: 'Skapat av användaren',
        author: 'Clinician User',
        updatedAt: '2026-12-14T10:00:00.000Z',
        targetModel: { optimizedForModel: 'custom', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [],
      edges: [],
    }
    await writeFile(join(wfDir, 'simple-assistant-router.json'), `${JSON.stringify(customUserWf, null, 2)}\n`, 'utf8')

    await storage.ensureSeeded(root)

    const upgraded = await storage.loadWorkflow(root, 'medgemma2-vs-gemma4-ab')
    expect(upgraded.manifest.version).toBe('2.0.0')
    expect(upgraded.nodes.some(n => n.type === 'eval.clinical_ab_report')).toBe(true)
    const medNode = upgraded.nodes.find(n => n.id === 'llm_medgemma2')
    expect(medNode?.params.modelOverride).toBe('ollama/custom-medgemma:27b')
    expect(medNode?.params.reasoningEffort).toBe('low')

    // Verify user-authored workflow was NOT overwritten
    const preservedUser = JSON.parse(await readFile(join(wfDir, 'simple-assistant-router.json'), 'utf8')) as WorkflowDocument
    expect(preservedUser.manifest.author).toBe('Clinician User')
    expect(preservedUser.manifest.name).toBe('Mitt Eget Flöde')
  })
})
