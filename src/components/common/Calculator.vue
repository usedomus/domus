<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 flex items-center justify-center z-[100000]"
    >
    <div
      class="fixed inset-0 bg-black/70 backdrop-blur-sm"
      @click="closeCalculator"
    ></div>

    <div class="surface-dark bg-gray-800 rounded-2xl p-6 w-80 relative z-10 shadow-2xl">
      <!-- Header -->
      <div class="flex items-center justify-between mb-6">
        <h3 class="text-lg font-semibold text-white">CALCULADORA</h3>
        <button @click="closeCalculator" class="text-gray-400 hover:text-white">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Display -->
      <div class="bg-gray-900 rounded-lg p-4 mb-4">
        <div class="text-right text-2xl font-mono text-white min-h-[2rem]">
          {{ displayValue }}
        </div>
      </div>

      <!-- Buttons Grid -->
      <div class="grid grid-cols-4 gap-2">
        <!-- Row 1 -->
        <button
          @click="clearAll"
          class="col-span-3 bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          AC
        </button>
        <button
          @click="inputOperator('/')"
          class="bg-orange-500 hover:bg-orange-400 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          ÷
        </button>

        <!-- Row 2 -->
        <button
          @click="inputNumber('7')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          7
        </button>
        <button
          @click="inputNumber('8')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          8
        </button>
        <button
          @click="inputNumber('9')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          9
        </button>
        <button
          @click="inputOperator('*')"
          class="bg-orange-500 hover:bg-orange-400 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          ×
        </button>

        <!-- Row 3 -->
        <button
          @click="inputNumber('4')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          4
        </button>
        <button
          @click="inputNumber('5')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          5
        </button>
        <button
          @click="inputNumber('6')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          6
        </button>
        <button
          @click="inputOperator('-')"
          class="bg-orange-500 hover:bg-orange-400 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          −
        </button>

        <!-- Row 4 -->
        <button
          @click="inputNumber('1')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          1
        </button>
        <button
          @click="inputNumber('2')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          2
        </button>
        <button
          @click="inputNumber('3')"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          3
        </button>
        <button
          @click="inputOperator('+')"
          class="bg-orange-500 hover:bg-orange-400 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          +
        </button>

        <!-- Row 5 -->
        <button
          @click="inputNumber('0')"
          class="col-span-2 bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          0
        </button>
        <button
          @click="inputDecimal"
          class="bg-gray-600 hover:bg-gray-500 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          ,
        </button>
        <button
          @click="calculate"
          class="bg-orange-500 hover:bg-orange-400 text-white font-semibold py-4 rounded-lg transition-colors"
        >
          =
        </button>
      </div>

      <!-- Separator -->
      <hr class="border-gray-600 my-6">

      <!-- Action Buttons -->
      <div class="flex gap-3">
        <button
          @click="closeCalculator"
          class="flex items-center justify-center gap-2 flex-1 px-4 py-2 text-sm font-medium text-gray-300 bg-gray-700 rounded-lg hover:bg-gray-600"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
          Cancelar
        </button>
        <button
          @click="confirmValue"
          class="flex items-center justify-center gap-2 flex-1 px-4 py-2 text-sm font-medium text-white bg-orange-500 rounded-lg hover:bg-orange-400"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
          </svg>
          Confirmar
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, toRef, watch } from 'vue';
import { useOverlayHistory } from '@/composables/useOverlayHistory';

interface Props {
  show: boolean;
  initialValue?: number | string;
}

interface Emits {
  (e: 'close'): void;
  (e: 'confirm', value: number): void;
}

const props = withDefaults(defineProps<Props>(), {
  initialValue: 0
});

const emit = defineEmits<Emits>();

useOverlayHistory(toRef(props, 'show'), () => emit('close'));

const displayValue = ref('0');
const currentValue = ref(0);
const previousValue = ref(0);
const operator = ref('');
const waitingForOperand = ref(false);

// Formatar número para exibição brasileira
const formatDisplay = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(value);
};

// Converter string brasileira para número
const parseDisplayValue = (value: string) => {
  return Number.parseFloat(value.replace(/\./g, '').replace(',', '.')) || 0;
};

// Inicializar com valor inicial
watch(() => props.show, (newShow) => {
  if (newShow) {
    const initial = typeof props.initialValue === 'string' 
      ? parseDisplayValue(props.initialValue)
      : (props.initialValue || 0);
    
    currentValue.value = initial;
    displayValue.value = initial === 0 ? '0' : formatDisplay(initial);
    previousValue.value = 0;
    operator.value = '';
    waitingForOperand.value = false;
  }
});

const inputNumber = (num: string) => {
  if (waitingForOperand.value) {
    displayValue.value = num;
    waitingForOperand.value = false;
  } else {
    displayValue.value = displayValue.value === '0' ? num : displayValue.value + num;
  }
  
  currentValue.value = parseDisplayValue(displayValue.value);
};

const inputDecimal = () => {
  if (waitingForOperand.value) {
    displayValue.value = '0,';
    waitingForOperand.value = false;
  } else if (displayValue.value.indexOf(',') === -1) {
    displayValue.value += ',';
  }
};

const inputOperator = (nextOperator: string) => {
  const inputValue = parseDisplayValue(displayValue.value);

  if (previousValue.value === 0) {
    previousValue.value = inputValue;
  } else if (operator.value) {
    const result = performCalculation();
    displayValue.value = formatDisplay(result);
    currentValue.value = result;
    previousValue.value = result;
  }

  waitingForOperand.value = true;
  operator.value = nextOperator;
};

const performCalculation = () => {
  const prev = previousValue.value;
  const current = parseDisplayValue(displayValue.value);

  switch (operator.value) {
    case '+':
      return prev + current;
    case '-':
      return prev - current;
    case '*':
      return prev * current;
    case '/':
      return current !== 0 ? prev / current : prev;
    default:
      return current;
  }
};

const calculate = () => {
  if (operator.value && !waitingForOperand.value) {
    const result = performCalculation();
    displayValue.value = formatDisplay(result);
    currentValue.value = result;
    previousValue.value = 0;
    operator.value = '';
    waitingForOperand.value = true;
  }
};

const clearAll = () => {
  displayValue.value = '0';
  currentValue.value = 0;
  previousValue.value = 0;
  operator.value = '';
  waitingForOperand.value = false;
};

const closeCalculator = () => {
  emit('close');
};

const confirmValue = () => {
  emit('confirm', currentValue.value);
};
</script>
