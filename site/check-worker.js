import { check } from '../src/modules/room/scene/measure.js'

// Measuring every part takes a few seconds, so it is done away from the page.
onmessage = ({ data }) => {
  const { problems, warnings } = check(data)
  postMessage({ problems, warnings })
}
