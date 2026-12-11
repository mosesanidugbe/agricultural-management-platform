export type DevelopmentStage = { key:string; label:string }
const stage=(key:string,label:string):DevelopmentStage=>({key,label})
const commonStart=[stage('land-preparation','Land preparation'),stage('planting','Planting')]
const commonEnd=[stage('maturity','Maturity'),stage('harvesting','Harvesting')]
const generic=[...commonStart,stage('emergence','Emergence / establishment'),stage('vegetative-growth','Vegetative growth'),
  stage('flowering','Flowering'),stage('yield-development','Yield development'),...commonEnd]
const maize=[...commonStart,stage('germination','Germination'),stage('vegetative-growth','Vegetative growth'),
  stage('tasseling-silking','Tasseling and silking'),stage('grain-filling','Grain filling'),...commonEnd]
const fruitingVegetables=[...commonStart,stage('establishment','Seedling establishment'),stage('vegetative-growth','Vegetative growth'),
  stage('flowering','Flowering'),stage('fruit-set','Fruit set'),stage('fruit-development','Fruit development'),
  stage('ripening','Ripening'),stage('harvesting','Harvesting')]
const cassava=[...commonStart,stage('sprouting','Sprouting / establishment'),stage('vegetative-growth','Canopy development'),
  stage('root-initiation','Storage root initiation'),stage('root-bulking','Storage root bulking'),...commonEnd]

/** Configure aliases and stage labels here. Existing observation labels are historical snapshots. */
export const cropStageProfiles=[
  {id:'maize',match:/\b(maize|corn|sweetcorn)\b/i,stages:maize},
  {id:'fruiting-vegetable',match:/\b(tomato(?:es)?|peppers?|habaneros?|chillies|chilli|chili|capsicums?)\b/i,stages:fruitingVegetables},
  {id:'cassava',match:/\b(cassava|manioc|yuca)\b/i,stages:cassava},
] as const
export function stagesForCrop(crop:string):readonly DevelopmentStage[] {
  return cropStageProfiles.find(profile=>profile.match.test(crop.normalize('NFKC')))?.stages??generic
}
