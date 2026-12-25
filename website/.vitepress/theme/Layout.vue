<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'
import { useData, withBase } from 'vitepress'
const { lang } = useData()
</script>

<template>
  <DefaultTheme.Layout>
    <template #doc-before>
      <div class="development-notice">
        <span class="status-dot" aria-hidden="true" />
        <template v-if="lang === 'ko'">
          1.0 사전 배포 버전 문서입니다. 0.x를 쓰고 있다면
          <a :href="withBase('/ko/guides/migration.html')">달라진 점</a>을
          확인하세요.
        </template>
        <template v-else>
          Documentation for the 1.0 prerelease. If you use 0.x, read the
          <a :href="withBase('/guides/migration.html')">migration guide</a>.
        </template>
      </div>
    </template>
  </DefaultTheme.Layout>
</template>
