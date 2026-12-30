/** The words of `client/project/dtvina/output/`. */
export const outputEn = {
  dtvOutput: {
    title: 'Record output',
    whole: 'Record every operation',
    count: 'Operations to record: {{value}}',
    progress: 'Done {{done}} / {{total}} {{uom}}',
    done: '{{progress}}, finished',
    qty: 'Made this time',
    who: 'Person or team',
    from: 'Start',
    to: 'End',
    timeOf: '{{name}}, time',
    saved: 'Output recorded',
    failed: 'The output was not recorded. Try again.',
    wrong: {
      left: 'This operation has only {{left}} left to make.',
      material:
        'The material issued to the workshop is enough for {{left}} more only. Issue more first.',
      before:
        'The operation before ({{before}}) has made enough for {{left}} only. Record more there first.',
      time: 'The start must be before the end.',
      short:
        'The last output has only just ended, so no time is left for this operation. Change its start and end.',
    },
    refusals: {
      ACCOUNTING_MFG_JOB_CARD_OVERLAP:
        'This person or team is already recorded on other work at that time. Change the time or the name.',
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_ISSUE_WAITS:
        'Not enough in the warehouse yet (there / needed): {{items}}. The rest is on its way on {{papers}}; issue it once received. To go ahead, lower the quantity to what is there.',
      ACCOUNTING_DTV_ISSUE_LATE:
        'Not enough in the warehouse yet (there / needed): {{items}}. The rest is on its way on {{papers}}, {{days}} days late: ask Purchasing to press the supplier. To go ahead, lower the quantity to what is there.',
      ACCOUNTING_DTV_OUTPUT_CLOSED:
        'Output is recorded only on a work order that is open or in progress.',
      ACCOUNTING_DTV_OUTPUT_NO_MATERIAL:
        'No material was issued to the workshop for this work order, so only its first operation can be recorded. Press Issue materials to the workshop first.',
      ACCOUNTING_DTV_OUTPUT_MATERIAL:
        'The material issued is enough for {{enough}} of {{total}} only. Issue more to the workshop, or record less.',
      ACCOUNTING_DTV_ENTRY_NO_MATERIAL:
        'No material was issued to the workshop for work order {{number}}. Open it, press Issue materials to the workshop, then confirm this again.',
      ACCOUNTING_DTV_OUTPUT_OVERLAP:
        '{{who}} is already recorded on work order {{order}} from {{from}} to {{to}}. Change the time or the name.',
      ACCOUNTING_DTV_OUTPUT_LEFT:
        'The operation {{operation}} has only {{left}} left to make.',
      ACCOUNTING_DTV_OUTPUT_BEFORE:
        'The operation {{operation}} can take only {{left}} more: {{before}}, the operation before it, has made no more.',
    },
  },
};
