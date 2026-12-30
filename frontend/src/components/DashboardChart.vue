<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { init, use } from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  rows: { type: Array, required: true },
  kind: { type: String, required: true },
  label: { type: String, required: true },
})
const host = ref(null)
let chart
let observer

function render() {
  const bar = props.kind === 'bar'
  const category = {
    type: 'category',
    data: props.rows.map((row) => (bar ? row.category : row.month)),
    axisLabel: { overflow: 'truncate', width: 84 },
  }
  const value = {
    type: 'value',
    name: '人时',
    min: 0,
    ...(bar ? { nameLocation: 'middle', nameGap: 30 } : {}),
  }
  chart?.setOption(
    {
      grid: { left: 14, right: 20, top: 35, bottom: bar ? 42 : 18, containLabel: true },
      tooltip: { trigger: 'axis', valueFormatter: (value) => value.toFixed(2) + ' 人时' },
      xAxis: bar ? value : category,
      yAxis: bar ? category : value,
      series: [
        {
          type: props.kind,
          data: props.rows.map((row) => row.totalMinutes / 60),
          itemStyle: { color: bar ? '#27775b' : '#136c7d' },
        },
      ],
    },
    true,
  )
}
onMounted(() => {
  chart = init(host.value)
  render()
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(host.value)
})
watch(() => props.rows, render)
onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
})
</script>

<template>
  <div ref="host" class="dashboard-chart" role="img" :aria-label="label" />
</template>

<style scoped>
.dashboard-chart {
  width: 100%;
  height: 250px;
}
</style>
