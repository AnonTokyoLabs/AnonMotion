import {
  Still,
  AbsoluteFill,
  Box,
  createContext,
  useContext,
  useCurrentScale,
  getInputProps,
} from "anonmotion";

const Swatch = createContext("red");

function SwatchBox({ left }: { left: number }) {
  return <Box absolute left={left} top={0} width={25} height={25} bg={useContext(Swatch)} />;
}

function Poster() {
  const input = getInputProps<{ accent?: string }>();
  const scaleBg = useCurrentScale() === 2 ? "lime" : "red";
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <SwatchBox left={0} />
      <Swatch.Provider value="blue">
        <SwatchBox left={25} />
        <Swatch value="yellow">
          <SwatchBox left={50} />
        </Swatch>
      </Swatch.Provider>
      <Box absolute left={75} top={0} width={25} height={25} bg={scaleBg} />
      <Box absolute left={0} top={25} width={100} height={25} bg={input.accent || "gray"} />
    </AbsoluteFill>
  );
}

export default () => (
  <Still
    id="poster"
    component={Poster}
    width={200}
    height={100}
    scale={2}
    defaultProps={{ accent: "purple" }}
  />
);
