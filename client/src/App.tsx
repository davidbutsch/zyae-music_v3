import { ScrollRestore } from "@/components";
import { AppProvider } from "@/providers";
import { AppRoutes } from "@/routes";
import { NetworkNotifier } from "@/features/offline";

const App = (): JSX.Element => {
  return (
    <AppProvider>
      <AppRoutes />
      <ScrollRestore />
      <NetworkNotifier />
      {/* {!xs && <ReactQueryDevtools />} */}
    </AppProvider>
  );
};

export default App;
