// Scores the store's search against a set of cases. Pure functions: no I/O.
const PAGE_SIZE = 10

// 1 for first place, 2 for second... 0 when no expected product came back.
function findRank(names, expected) {
    return names.findIndex((name) => expected.includes(name)) + 1
}

export function scoreCase(store, testCase) {
    const names = store.search(testCase.filters).map((product) => product.name)
    const firstPage = names.slice(0, PAGE_SIZE)
    const forbidden = testCase.forbidden ?? []
    const rank = findRank(names, testCase.expected)

    return {
        id: testCase.id,
        knownGap: Boolean(testCase.knownGap),
        rank,
        passed: testCase.expected.every((name) => firstPage.includes(name)) && !forbidden.some((name) => names.includes(name)),
        isTop: rank === 1,
    }
}

function average(values) {
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

export function evaluateSearch(store, testCases) {
    const results = testCases.map((testCase) => scoreCase(store, testCase))
    return {
        results,
        passRate: average(results.map((result) => (result.passed ? 1 : 0))),
        topRate: average(results.map((result) => (result.isTop ? 1 : 0))),
        meanReciprocalRank: average(results.map((result) => (result.rank ? 1 / result.rank : 0))),
    }
}

export function formatReport(report) {
    const percent = (value) => `${(value * 100).toFixed(0)}%`
    const lines = report.results.map((result) => {
        const status = result.passed ? 'pass' : result.knownGap ? 'gap ' : 'FAIL'
        return `${status}  rank ${String(result.rank || '-').padStart(2)}  ${result.id}`
    })
    lines.push(
        `cases ${report.results.length} | pass ${percent(report.passRate)} | first place ${percent(report.topRate)} | MRR ${report.meanReciprocalRank.toFixed(3)}`,
    )
    return lines.join('\n')
}
