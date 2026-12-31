import groovy.json.JsonOutput
// First measured-API preprocessor invocation anchors the window, not JVM startup time.
if (props.getProperty('perf.t0') == null) {
    synchronized (props) {
        if (props.getProperty('perf.t0') == null) {
            long t0 = System.currentTimeMillis()
            long offset = (props.getProperty('ramp.seconds').toLong() + props.getProperty('warmup.seconds').toLong()) * 1000L
            long duration = props.getProperty('measure.seconds').toLong() * 1000L
            def window = [firstApiMs: t0, measureStartMs: t0 + offset, measureEndMs: t0 + offset + duration]
            new File(props.getProperty('timing.file')).setText(JsonOutput.toJson(window), 'UTF-8')
            props.setProperty('perf.t0', t0.toString())
        }
    }
}