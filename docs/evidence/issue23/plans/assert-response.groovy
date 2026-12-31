import groovy.json.JsonSlurper
// No response bodies or credential values enter assertion messages/logs.
def mismatch = { String field -> throw new IllegalStateException('FIXTURE_MISMATCH:' + field) }
try {
    if (prev.getResponseCode() != '200') {
        AssertionResult.setFailure(true)
        AssertionResult.setFailureMessage('HTTP_STATUS')
        return
    }
    def envelope = new JsonSlurper().parseText(prev.getResponseDataAsString())
    if (envelope.code != 'OK' || !envelope.requestId || !(envelope.data instanceof Map)) {
        throw new IllegalArgumentException('schema')
    }
    def data = envelope.data
    switch (props.getProperty('scenario')) {
        case 'list':
            def ids = new JsonSlurper().parseText(props.getProperty('expected.list.ids')).collect { it as Long }
            if (data.page != 1 || data.pageSize != 20 || data.total != props.getProperty('expected.list.total').toLong()) mismatch('list-page-total')
            if (!(data.items instanceof List) || data.items.collect { it.id as Long } != ids) mismatch('list-ids-order')
            if (data.items.any { !(it.effectiveVersionId instanceof Number) || it.effectiveVersionId < 1 }) mismatch('published-version')
            break
        case 'detail':
            ['id', 'effectiveVersionId', 'remainingCapacity', 'registeredCount'].each { key ->
                if (data[key] != props.getProperty('expected.detail.' + key).toLong()) mismatch('detail-' + key)
            }
            if (data.availability != props.getProperty('expected.detail.availability')) mismatch('detail-availability')
            if (!(data.descriptionHtml instanceof String) || !data.descriptionHtml.trim()) mismatch('detail-content')
            break
        case 'dashboard':
            ['totalMinutes', 'volunteerCount', 'participationCount', 'activityCount'].each { key ->
                if (data[key] != props.getProperty('expected.dashboard.' + key).toLong()) mismatch('dashboard-' + key)
            }
            if (!(data.details.items instanceof List) || data.details.items.isEmpty() || data.details.page != 1 || data.details.pageSize != 20) mismatch('dashboard-detail')
            break
        default:
            throw new IllegalArgumentException('unknown-scenario')
    }
} catch (Exception error) {
    AssertionResult.setFailure(true)
    def message = error.message ?: ''
    AssertionResult.setFailureMessage(message.startsWith('FIXTURE_MISMATCH:') ? message : 'BUSINESS_ASSERTION:INVALID_SCHEMA')
}